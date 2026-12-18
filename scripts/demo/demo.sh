#!/usr/bin/env bash
# Khởi động / dừng LabelX + CVAT để demo (chạy trong WSL/Linux, nơi có Docker).
#
#   scripts/demo/demo.sh start [--skip-cvat] [--detector] [--poll]
#                                                        bật CVAT + hạ tầng + API/worker/beat/UI, in địa chỉ;
#                                                        --detector: thêm Faster R-CNN chạy CPU (cổng 8501)
#   scripts/demo/demo.sh stop                            dừng LabelX và CVAT (giữ dữ liệu)
#   scripts/demo/demo.sh status                          trạng thái LabelX, container CVAT và cổng
#   scripts/demo/demo.sh cvat-password                   in lại thông tin đăng nhập CVAT demo
#
# Từ Windows dùng: powershell -ExecutionPolicy Bypass -File scripts\demo\demo.ps1 start
#
# CVAT dùng compose upstream đã ghim sẵn trong infrastructure/cvat/upstream (không cần git clone),
# phiên bản lấy từ infrastructure/cvat/version.conf. Tài khoản quản trị CVAT demo được tạo một lần,
# mật khẩu ngẫu nhiên lưu ở .cache/demo/cvat-credentials.txt (không commit).
# Biến tuỳ chọn: CVAT_DEMO_USER (mặc định demo_admin), CVAT_DEMO_PASSWORD.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=/dev/null
source <(sed 's/\r$//' "$ROOT/infrastructure/cvat/version.conf")
CVAT_COMPOSE_FILE="$ROOT/infrastructure/cvat/upstream/docker-compose.yml"
RUN_DIR="$ROOT/.cache/demo"
CRED="$RUN_DIR/cvat-credentials.txt"
CVAT_USER="${CVAT_DEMO_USER:-demo_admin}"
CVAT_URL="http://$CVAT_HOST:$CVAT_PORT"
TOKEN_CHANGED=0
mkdir -p "$RUN_DIR"

# Shell không tương tác không nạp nvm/uv: thêm vào PATH để dùng Node 22 và uv của WSL.
export PATH="$HOME/.local/bin:$PATH"
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then . "$NVM_DIR/nvm.sh" >/dev/null; fi

# Checkout trên Windows (autocrlf) có CRLF nên WSL không chạy được dev-stack.sh trực tiếp: chuyển sang LF
# ở .cache/demo/ và cố định ROOT; file gốc không bị sửa.
STACK="$RUN_DIR/dev-stack.sh"
make_stack() {
  sed -e 's/\r$//' -e "s|^ROOT=.*|ROOT=\"$ROOT\"|" "$ROOT/scripts/dev-stack.sh" > "$STACK"
}

say() { printf '\033[32m[%s] ▶\033[0m %s\n' "$(date +%H:%M:%S)" "$*"; }
info() { printf '\033[2m          %s\033[0m\n' "$*"; }
die()  { printf '\033[31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

cvat() {
  CVAT_VERSION="$CVAT_VERSION" CVAT_HOST="$CVAT_HOST" CVAT_PORT="$CVAT_PORT" \
    docker compose -p labelx-cvat -f "$CVAT_COMPOSE_FILE" "$@"
}

preflight() {
  command -v docker >/dev/null || die "Không thấy docker trong WSL."
  docker info >/dev/null 2>&1 || die "Docker daemon chưa chạy. Bật bằng: sudo service docker start (hoặc mở Docker Desktop)."
  [ -f "$CVAT_COMPOSE_FILE" ] || die "Thiếu $CVAT_COMPOSE_FILE"
  if ! command -v uv >/dev/null && [ ! -x "$HOME/.local/bin/uv" ]; then
    die "Thiếu uv trong WSL. Chạy: bash scripts/init-develop-environment.sh --install-global"
  fi
  command -v node >/dev/null && [ "$(node -p 'process.platform')" = linux ] \
    || die "Thiếu Node dành cho Linux trong WSL (cần >= 22; node của Windows không dùng được). Cài bằng nvm."
  make_stack
  # .env cho backend/frontend (giữ nguyên nếu đã có)
  if [ ! -f "$ROOT/src/backend/.env" ] || [ ! -f "$ROOT/src/frontend/.env.local" ]; then
    say "Tạo file .env"
    node "$ROOT/scripts/development/environment.cjs" env
  fi
}

wait_cvat() {
  local i
  for ((i = 0; i < 90; i++)); do
    if curl -fsS "$CVAT_URL/api/server/about" 2>/dev/null | grep -Eq "\"version\"[[:space:]]*:[[:space:]]*\"${CVAT_VERSION#v}\""; then
      return 0
    fi
    sleep 2
  done
  die "CVAT chưa phản hồi ${CVAT_VERSION#v} tại $CVAT_URL sau 180s. Xem: docker compose -p labelx-cvat logs"
}

ensure_cvat_admin() {
  [ -f "$CRED" ] && return 0
  local pw="${CVAT_DEMO_PASSWORD:-$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 20)}"
  say "Tạo tài khoản quản trị CVAT '$CVAT_USER'"
  if cvat exec -T -e DJANGO_SUPERUSER_USERNAME="$CVAT_USER" -e DJANGO_SUPERUSER_PASSWORD="$pw" \
      -e DJANGO_SUPERUSER_EMAIL="$CVAT_USER@example.com" \
      cvat_server python3 manage.py createsuperuser --noinput >/dev/null 2>&1; then
    umask 077
    printf 'url: %s\nuser: %s\npassword: %s\n' "$CVAT_URL" "$CVAT_USER" "$pw" > "$CRED"
    info "Đã lưu thông tin đăng nhập: .cache/demo/cvat-credentials.txt"
  else
    info "Không tạo được (tài khoản có thể đã tồn tại) — dùng tài khoản CVAT hiện có."
  fi
}

# LabelX đọc CVAT bằng PAT chỉ đọc (CVAT_SERVICE_TOKEN); thiếu token thì /api/datasets/ trả 502.
# Chỉ tạo khi .env còn trống; token không được in ra.
ensure_cvat_token() {
  local env_file="$ROOT/src/backend/.env"
  # .env có thể là CRLF (checkout Windows): bỏ \r trước khi kiểm giá trị rỗng.
  if tr -d '\r' < "$env_file" | grep -q '^CVAT_SERVICE_TOKEN=.\+'; then return 0; fi
  say "Tạo PAT CVAT chỉ đọc cho LabelX (CVAT_SERVICE_TOKEN)"
  local out tok
  out="$(sed 's/\r$//' "$ROOT/scripts/demo/cvat_demo_token.py" \
    | cvat exec -T -e DEMO_CVAT_USER="$CVAT_USER" cvat_server python3 manage.py shell 2>&1)" || true
  tok="$(printf '%s' "$out" | sed -n 's/^PAT=//p' | tr -d '\r')"
  [ -n "$tok" ] || die "Không tạo được PAT CVAT: $(printf '%s' "$out" | tail -3)"
  sed -i "s|^CVAT_SERVICE_TOKEN=.*|CVAT_SERVICE_TOKEN=$tok|" "$env_file"
  info "Đã ghi token vào src/backend/.env; khởi động lại API/worker để nạp."
  TOKEN_CHANGED=1
}

# Detector Faster R-CNN (BDD100K) chạy CPU trong container. Cần checkpoint ở .cache/models (tải một lần,
# kiểm MD5 theo manifest). Không đụng tới token/URL đã cấu hình trong .env nếu có.
CKPT_NAME="faster_rcnn_r50_fpn_3x_det_bdd100k.pth"
CKPT="$ROOT/.cache/models/$CKPT_NAME"
CKPT_MD5="d2a866749432b7bd8436f0001c1625d7"
CKPT_URL="https://web.archive.org/web/20250219032106id_/https://dl.cv.ethz.ch/bdd100k/det/models/$CKPT_NAME"

ensure_detector() {
  say "Bật detector Faster R-CNN (CPU)"
  mkdir -p "$ROOT/.cache/models"
  if [ ! -f "$CKPT" ] || [ "$(md5sum "$CKPT" | cut -d' ' -f1)" != "$CKPT_MD5" ]; then
    info "Tải checkpoint 166 MB (web.archive.org, tự tiếp tục khi bị ngắt)"
    local i
    for i in 1 2 3 4 5 6; do
      curl -sS --fail --location --continue-at - --connect-timeout 30 --max-time 600 -o "$CKPT" "$CKPT_URL" && break
      sleep 3
    done
    [ "$(md5sum "$CKPT" | cut -d' ' -f1)" = "$CKPT_MD5" ] || die "Checkpoint sai MD5; xoá $CKPT và chạy lại."
  fi
  (
    cd "$ROOT/src/backend"
    [ -n "${WSL_DISTRO_NAME:-}" ] && export UV_PROJECT_ENVIRONMENT="${UV_PROJECT_ENVIRONMENT:-.venv-wsl}"
    if ! tr -d '\r' < .env | grep -q '^DETECTOR_SERVICE_TOKEN=.\{32,\}'; then
      uv run --frozen python ../../scripts/development/detector_runtime.py configure --checkpoint "$CKPT" >/dev/null
    fi
    sed -i 's/^DETECTOR_DEVICE=.*/DETECTOR_DEVICE=cpu/' .env
    uv run --frozen python ../../scripts/development/detector_runtime.py up
  )
  info "Detector: http://127.0.0.1:8501 (health cần token trong .env)"
}

LX_CRED="$RUN_DIR/labelx-credentials.txt"
LX_USER="${LABELX_DEMO_USER:-labelx_admin}"

# Tạo superuser LabelX (một lần) và luôn gán super_admin toàn hệ thống để không bị 403 theo dataset.
ensure_labelx_admin() {
  say "Chuẩn bị tài khoản quản trị LabelX '$LX_USER'"
  [ -n "${WSL_DISTRO_NAME:-}" ] && export UV_PROJECT_ENVIRONMENT="${UV_PROJECT_ENVIRONMENT:-.venv-wsl}"
  (
    cd "$ROOT/src/backend"
    if [ ! -f "$LX_CRED" ]; then
      local pw="${LABELX_DEMO_PASSWORD:-$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 16)}"
      if DJANGO_SUPERUSER_USERNAME="$LX_USER" DJANGO_SUPERUSER_PASSWORD="$pw" \
          DJANGO_SUPERUSER_EMAIL="$LX_USER@example.com" \
          uv run --frozen python manage.py createsuperuser --noinput >/dev/null 2>&1; then
        umask 077
        printf 'url: http://localhost:%s\nuser: %s\npassword: %s\n' "${LABELX_FE_PORT:-3000}" "$LX_USER" "$pw" > "$LX_CRED"
        info "Đã lưu thông tin đăng nhập: .cache/demo/labelx-credentials.txt"
      else
        info "Không tạo được (tài khoản có thể đã tồn tại) — dùng tài khoản hiện có."
      fi
    fi
    uv run --frozen python manage.py assign_role "$LX_USER" super_admin 2>&1 | tail -1 | sed 's/^/          /'
  ) || info "Không gán được super_admin; chạy tay: manage.py assign_role $LX_USER super_admin"
}

cmd_start() {
  local skip_cvat=0 detector=0 stack_args=()
  for a in "$@"; do
    case "$a" in
      --skip-cvat) skip_cvat=1 ;;
      --detector) detector=1 ;;
      --poll) stack_args+=(--poll) ;;
      *) die "Tham số lạ: $a" ;;
    esac
  done
  preflight
  if [ "$skip_cvat" = 0 ]; then
    say "Bật CVAT $CVAT_VERSION tại $CVAT_URL (lần đầu kéo image, có thể vài phút)"
    cvat up -d --wait --wait-timeout 600
    wait_cvat
    ensure_cvat_admin
    ensure_cvat_token
  fi
  if [ "$detector" = 1 ]; then ensure_detector; TOKEN_CHANGED=1; fi
  say "Bật LabelX: hạ tầng + migrate + API, worker, beat, UI"
  bash "$STACK" start "${stack_args[@]}"
  # Token mới ghi vào .env: tiến trình backend đang chạy phải khởi động lại để đọc.
  if [ "${TOKEN_CHANGED:-0}" = 1 ]; then bash "$STACK" restart be; fi
  ensure_labelx_admin
  echo
  say "DEMO SẴN SÀNG"
  echo "  LabelX UI  : http://localhost:${LABELX_FE_PORT:-3000}"
  echo "  LabelX API : http://localhost:${LABELX_API_PORT:-8000}"
  if [ "$skip_cvat" = 0 ]; then
    echo "  CVAT       : $CVAT_URL"
    [ -f "$CRED" ] && sed 's/^/  CVAT login : /' "$CRED" | grep -v 'url:'
  fi
  [ -f "$LX_CRED" ] && sed 's/^/  LabelX login: /' "$LX_CRED" | grep -v 'url:'
  echo "  Dừng demo  : bash scripts/demo/demo.sh stop"
}

cmd_stop() {
  say "Dừng LabelX"
  make_stack
  bash "$STACK" stop || true
  if docker info >/dev/null 2>&1; then
    say "Tắt CVAT (giữ dữ liệu)"
    cvat down || true
    if docker ps --format '{{.Names}}' | grep -q detector-worker; then
      # compose bắt buộc biến DETECTOR_MODEL_DIR/TOKEN: để detector_runtime.py tự nạp từ .env
      ( cd "$ROOT/src/backend" && UV_PROJECT_ENVIRONMENT="${UV_PROJECT_ENVIRONMENT:-.venv-wsl}" \
          uv run --frozen python ../../scripts/development/detector_runtime.py down ) || true
    fi
  fi
  say "Đã dừng demo."
}

cmd_status() {
  make_stack
  bash "$STACK" status || true
  echo
  echo "CVAT ($CVAT_URL):"
  cvat ps 2>/dev/null || echo "  (không chạy)"
}

case "${1:-}" in
  start)         shift; cmd_start "$@" ;;
  stop)          cmd_stop ;;
  status)        cmd_status ;;
  cvat-password) [ -f "$CRED" ] && cat "$CRED" || die "Chưa có thông tin đăng nhập; chạy start trước." ;;
  *) awk 'NR==1{next} /^[^#]/{exit} {sub(/^# ?/,""); print}' "$0"; exit 2 ;;
esac

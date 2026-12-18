import type { components } from '@/lib/api/contract';
import { apiClient, ApiRequestError } from '@/lib/api/client';
import { translate, type Locale, type MessageKey, type TFunction } from '@/lib/i18n';
import { INTL_TAG } from '@/lib/i18n/config';

// MBE-01: gate, waiver, reference, KPI evaluation và báo cáo hiệu quả (docs/04-api/openapi.yaml).
export type GateResult = components['schemas']['GateResult'];
export type GateCondition = components['schemas']['GateCondition'];
export type GateConditionName = components['schemas']['GateConditionName'];
export type Waiver = components['schemas']['Waiver'];
export type WaiverCreate = components['schemas']['WaiverCreate'];
export type WaiverDecision = components['schemas']['WaiverDecision'];
export type Evaluation = components['schemas']['Evaluation'];
export type EvaluationCreate = components['schemas']['EvaluationCreate'];
export type EffectivenessReport = components['schemas']['EffectivenessReport'];
export type MetricValue = components['schemas']['MetricValue'];
// MBE-03: báo cáo chất lượng của run, export, release và manifest.
export type RunReport = components['schemas']['RunReport'];
export type ReportExport = components['schemas']['ReportExport'];
export type ReportExportFormat = components['schemas']['ReportExportFormat'];
export type LedgerEntry = components['schemas']['LedgerEntry'];
export type Release = components['schemas']['Release'];
export type ReleaseManifest = components['schemas']['ReleaseManifest'];

/** Contract: chỉ coverage và agreement được waiver trong pilot (WaiverCreate). */
export const WAIVABLE_CONDITIONS: readonly GateConditionName[] = ['coverage', 'agreement'];

function unwrap<T>(result: { data?: T; error?: unknown; response: Response }): T {
  if (result.error || !result.data) throw new ApiRequestError(result.response.status, result.error, result.response.headers);
  return result.data;
}

async function csrf() {
  const result = await apiClient.GET('/api/auth/csrf/');
  if (!result.response.ok) throw new ApiRequestError(result.response.status, result.error, result.response.headers);
}

export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `fe-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export async function getGate(runId: number, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/api/runs/{id}/gate/', { params: { path: { id: runId } }, signal }));
}

export async function createWaiver(body: WaiverCreate, key: string) {
  await csrf();
  return unwrap(await apiClient.POST('/api/waivers/', { body, params: { header: { 'Idempotency-Key': key } } }));
}

export async function decideWaiver(id: number, body: WaiverDecision, key: string) {
  await csrf();
  return unwrap(await apiClient.POST('/api/waivers/{id}/approve/', { body, params: { path: { id }, header: { 'Idempotency-Key': key } } }));
}

export async function getRunReport(runId: number, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/api/runs/{id}/report/', { params: { path: { id: runId } }, signal, cache: 'no-store' }));
}

/** Idempotent theo (run, format): server trả lại export đã có cho cùng run/format. */
export async function createReportExport(runId: number, format: ReportExportFormat, key: string) {
  await csrf();
  return unwrap(await apiClient.POST('/api/runs/{id}/report/export/', {
    body: { format }, params: { path: { id: runId }, header: { 'Idempotency-Key': key } },
  }));
}

export async function listReleases(cursor: string | null, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/api/releases/', { params: { query: cursor ? { cursor } : {} }, signal, cache: 'no-store' }));
}

export async function getReleaseManifest(id: number, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/api/releases/{id}/manifest/', { params: { path: { id } }, signal, cache: 'no-store' }));
}

export async function approveRelease(id: number, note: string, key: string) {
  await csrf();
  return unwrap(await apiClient.POST('/api/releases/{id}/approve/', {
    body: note ? { note } : {}, params: { path: { id }, header: { 'Idempotency-Key': key } },
  }));
}

export async function createEvaluation(body: EvaluationCreate, key: string) {
  await csrf();
  return unwrap(await apiClient.POST('/api/evaluations/', { body, params: { header: { 'Idempotency-Key': key } } }));
}

export type Reference = components['schemas']['Reference'];

/** KPI evaluation của Dataset, mới nhất trước (BLOCKER-034 B-6); trang đầu 50 dòng đủ cho ô chọn phạm vi. */
export async function listEvaluations(datasetId: number, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/api/evaluations/', { params: { query: { dataset_id: datasetId } }, signal }));
}

/** Reference của Dataset, mới nhất trước; mặc định chỉ lấy reference đã khoá vì chỉ chúng chạy được evaluation. */
export async function listReferences(datasetId: number, signal?: AbortSignal, status: Reference['status'] = 'locked') {
  return unwrap(await apiClient.GET('/api/references/', { params: { query: { dataset_id: datasetId, status } }, signal }));
}

export async function getEvaluation(id: number, signal?: AbortSignal) {
  return unwrap(await apiClient.GET('/api/evaluations/{id}/', { params: { path: { id } }, signal }));
}

/** `id` của báo cáo hiệu quả là id KPI evaluation (backend ReportView tra KpiEvaluation theo pk). */
export async function getEffectivenessReport(evaluationId: number, signal?: AbortSignal): Promise<EffectivenessReport> {
  const result = await apiClient.GET('/api/reports/{id}/', { params: { path: { id: evaluationId }, query: { format: 'json' } }, signal });
  const data = unwrap(result);
  // format=json luôn trả object; nhánh string của contract chỉ dành cho pdf/csv.
  if (typeof data !== 'object' || data === null) throw new ApiRequestError(result.response.status, undefined, result.response.headers);
  return data;
}

// Bảng nhãn chỉ giữ KEY dịch; dịch lúc render bằng t(key) (không dựng chuỗi ở mức module).
export const GATE_CONDITION_LABEL_KEYS: Record<GateConditionName, MessageKey> = {
  coverage: 'reports.gate.condition.coverage',
  open_critical_issues: 'reports.gate.condition.open_critical_issues',
  rework_verified: 'reports.gate.condition.rework_verified',
  residual: 'reports.gate.condition.residual',
  agreement: 'reports.gate.condition.agreement',
};

export const SOURCE_REASON_KEYS: Record<string, MessageKey> = {
  selected_final: 'reports.sourceReason.selected_final',
  no_valid_final: 'reports.sourceReason.no_valid_final',
  origin_has_open_issue: 'reports.sourceReason.origin_has_open_issue',
};

/** Nhãn lý do chọn run nguồn. Trong component hãy truyền `t` từ useT(); không truyền thì dùng ngôn ngữ của tài liệu (chỉ an toàn sau khi hydrate). */
export function sourceReasonLabel(reason: string | null | undefined, t: TFunction = translate): string {
  if (!reason) return '';
  const key = SOURCE_REASON_KEYS[reason];
  return key ? t(key) : reason;
}

/** Tỷ lệ dạng `85.0%`. Khi truyền `locale` dùng dấu thập phân theo ngôn ngữ; không truyền thì giữ dạng cũ. */
export function percent(value: number | null | undefined, digits = 1, locale?: Locale): string | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  if (locale) return value.toLocaleString(INTL_TAG[locale], { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${(value * 100).toFixed(digits)}%`;
}

export const EXPORT_FORMATS: ReadonlyArray<{ key: ReportExportFormat; label: string; noteKey: MessageKey }> = [
  { key: 'pdf', label: 'PDF', noteKey: 'reports.export.note.pdf' },
  { key: 'csv', label: 'CSV', noteKey: 'reports.export.note.csv' },
  { key: 'json', label: 'JSON', noteKey: 'reports.export.note.json' },
];

export const EXPORT_STATUS_KEYS: Record<ReportExport['status'], MessageKey> = {
  queued: 'reports.export.status.queued',
  running: 'reports.export.status.running',
  completed: 'reports.export.status.completed',
  failed: 'reports.export.status.failed',
};

/** IssueFamily (contract): E1 thiếu box, E2 sai lớp, E3 trùng box, structural cảnh báo cấu trúc. */
export const ISSUE_FAMILY_KEYS: Record<string, MessageKey> = {
  E1: 'reports.family.E1',
  E2: 'reports.family.E2',
  E3: 'reports.family.E3',
  structural: 'reports.family.structural',
};

/** Trạng thái issue đã xác nhận nhưng chưa đóng (state-machines §3). */
export const OPEN_CONFIRMED_STATES = ['confirmed', 'fix_pending', 'recheck_pending', 'reopened'] as const;

/** Coverage của run = completed / eligible cộng trên các engine bắt buộc (LedgerEntry); null khi eligible = 0. */
export function requiredCoverage(entries: readonly LedgerEntry[]): number | null {
  const required = entries.filter((e) => e.required !== false);
  const eligible = required.reduce((sum, e) => sum + e.eligible, 0);
  return eligible ? required.reduce((sum, e) => sum + e.completed, 0) / eligible : null;
}

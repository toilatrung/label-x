import type { MessageKey } from '@/lib/i18n';

// Dữ liệu minh họa lấy từ docs/design/screens/{PerformanceEvaluation,Benchmark,AuditSampling,Calibration}.dc.html.
// TODO(backend): thay bằng API khi có endpoint (chưa có trong contract): GET /api/benchmarks/, POST /api/benchmarks/, POST /api/benchmarks/import-cvat/,
// GET /api/audit-samples/ (random | risk), POST /api/audit-samples/, GET /api/calibration/reviewers/, GET /api/calibration/models/, POST /api/calibration/assignments/.
// Mọi chữ hiển thị là khoá dịch (MessageKey) hoặc tên riêng/số liệu; bản dịch nằm ở lib/i18n/messages/*/calibration.ts và được dịch khi render.

/** Chữ hiển thị: khoá dịch kèm tham số tuỳ chọn. */
export interface TextRef { key: MessageKey; params?: Record<string, string | number> }

// Performance Evaluation: G-3 (thống nhất reviewer), G-4 (lỗi còn sót) và luồng ngẫu nhiên/rủi ro đã nối API (GET /api/evaluations/{id}/, GET /api/reports/{id}/).
// Phần dưới đây chưa có trong contract nên giữ minh họa kèm NotConnectedNotice.
export const PERF_BENCHMARK_STREAM = { name: 'Benchmark', n: '200', errors: '24', rate: '12.0%', useKey: 'calibration.sample.perf.benchmarkUse' } as const satisfies { name: string; n: string; errors: string; rate: string; useKey: MessageKey };

export const ACTIVE_CALIBRATIONS: ReadonlyArray<{ name: TextRef; progress?: { label: string; pct: number }; sub?: MessageKey }> = [
  { name: { key: 'calibration.sample.active.reviewer', params: { person: 'Bình Hồ' } }, progress: { label: '40 / 45', pct: 89 } },
  { name: { key: 'calibration.sample.active.reviewer', params: { person: 'An Nguyễn' } }, progress: { label: '43 / 45', pct: 96 } },
  { name: { key: 'calibration.sample.active.independentModel' }, sub: 'calibration.sample.active.missingCandidate' },
  { name: { key: 'calibration.sample.active.geometryEngine' }, sub: 'calibration.sample.active.thresholdEval' },
];

export const RANDOM_AUDIT_FIELDS: ReadonlyArray<{ k: MessageKey; v: TextRef | string; mono?: boolean; warn?: boolean }> = [
  { k: 'calibration.audit.field.seed', v: '20261004', mono: true },
  { k: 'calibration.audit.field.frames', v: '100 / 12,500' },
  { k: 'calibration.audit.field.method', v: { key: 'calibration.audit.field.methodValue' } },
  { k: 'calibration.audit.field.residual', v: { key: 'calibration.audit.field.residualValue', params: { rate: '4.0%', errors: 4, frames: 100 } }, warn: true },
];

type Tone = 'info' | 'success' | '';

export const RANDOM_AUDIT_ROWS: ReadonlyArray<{ frame: string; job: string; status: { tone: Tone; label: MessageKey }; result: TextRef | null }> = [
  { frame: 'Frame 01204', job: 'T-119 · Job 2273', status: { tone: '', label: 'calibration.audit.status.pending' }, result: null },
  { frame: 'Frame 01877', job: 'T-119 · Job 2274', status: { tone: 'info', label: 'calibration.audit.status.inReview' }, result: null },
  { frame: 'Frame 02310', job: 'T-120 · Job 2275', status: { tone: 'success', label: 'calibration.audit.status.reviewed' }, result: { key: 'calibration.audit.result.none' } },
  { frame: 'Frame 02955', job: 'T-120 · Job 2275', status: { tone: 'success', label: 'calibration.audit.status.reviewed' }, result: { key: 'calibration.audit.result.missingObject', params: { count: 1 } } },
];

export const RISK_ROWS: ReadonlyArray<{ name: MessageKey; n: string; errors: string; rate: string }> = [
  { name: 'calibration.audit.risk.modelDisagree', n: '40', errors: '17', rate: '42.5%' },
  { name: 'calibration.audit.risk.hardClasses', n: '25', errors: '9', rate: '36.0%' },
  { name: 'calibration.audit.risk.smallOccluded', n: '20', errors: '6', rate: '30.0%' },
  { name: 'calibration.audit.risk.cameraNight', n: '15', errors: '3', rate: '20.0%' },
];

export const REVIEWER_ROWS = [
  { name: 'Bình Hồ', agree: '40 / 45 (88.9%)', missed: '6.7%', missedWarn: true, falseAlarm: '4.4%', last: '2026-10-03 · Benchmark v1.2' },
  { name: 'An Nguyễn', agree: '43 / 45 (95.6%)', missed: '0.0%', missedWarn: false, falseAlarm: '2.2%', last: '2026-10-03 · Benchmark v1.2' },
  { name: 'Chi Lâm', agree: '44 / 45 (97.8%)', missed: '0.0%', missedWarn: false, falseAlarm: '2.2%', last: '2026-10-02 · Benchmark v1.2' },
] as const;

export const MODEL_ROWS: ReadonlyArray<{ name: string; threshold: string; precision: string | null; recall: string | null; warn: boolean; status: { tone: 'success' | 'warning'; label: MessageKey } }> = [
  { name: 'car', threshold: '0.60', precision: '91.2%', recall: '88.7%', warn: false, status: { tone: 'success', label: 'calibration.model.status.enough' } },
  { name: 'truck', threshold: '0.60', precision: '78.4%', recall: '72.1%', warn: true, status: { tone: 'success', label: 'calibration.model.status.enough' } },
  { name: 'pedestrian', threshold: '0.55', precision: '84.0%', recall: '80.3%', warn: false, status: { tone: 'success', label: 'calibration.model.status.enough' } },
  { name: 'motorbike', threshold: '0.55', precision: null, recall: null, warn: false, status: { tone: 'warning', label: 'calibration.model.status.insufficient' } },
];

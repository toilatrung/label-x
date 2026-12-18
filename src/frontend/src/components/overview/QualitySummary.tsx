'use client';

import React from 'react';
import Link from 'next/link';
import type { Dataset } from '@/lib/snapshots/api';
import type { Run } from '@/lib/execution/api';
import { engineStatusLabel } from '@/lib/execution/api';
import { ApiRequestError, errorMessage } from '@/lib/api/errors';
import { snapshotCode } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { ReviewVolumeChart } from './ReviewVolumeChart';
import {
  FAMILY_LABEL_KEYS,
  confirmedIssueCount,
  gateCondition,
  percentText,
  reviewedCount,
  taskFrameCount,
  useCandidateCategories,
  useCandidateTotals,
  useDatasetTasks,
  useEscalationTally,
  useLatestRun,
  useQueueSummary,
  useReworkCounts,
  useRunDetail,
  useRunGate,
  useRunEngines,
  useRunLedger,
  useRunMetrics,
  useTasksQuality,
  type LedgerEntry,
  type TaskQuality,
  type RunEngineStat,
  type Tone,
} from '@/lib/overview/api';

const TASK_GATE: Record<NonNullable<TaskQuality['gate_status']>, { tone: string; labelKey: MessageKey }> = {
  passed: { tone: 'lx-badge--success', labelKey: 'overview.gate.passed' },
  partial: { tone: 'lx-badge--warning', labelKey: 'overview.gate.partial' },
  blocked: { tone: 'lx-badge--danger', labelKey: 'overview.gate.blocked' },
};

type Ctx = Pick<ReturnType<typeof useI18n>, 't' | 'formatNumber'>;

interface QualitySummaryProps {
  currentDataset?: Dataset | null;
  /** Run người dùng đã chọn; không có thì dùng Quality Control Run mới nhất của Dataset. */
  selectedRun?: Run | null;
  selectedTaskScope?: string | null;
  onTaskScopeChange?: (task: string | null) => void;
}

interface QueryLike {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

const ENGINE_LABELS: Record<string, MessageKey> = {
  schema: 'overview.engine.schema',
  geometry: 'overview.engine.geometry',
  duplicate: 'overview.engine.duplicate',
  detector: 'overview.engine.detector',
  vlm: 'overview.engine.vlm',
  metric: 'overview.engine.metric',
};

const NOT_CHECKED_REASONS: Record<string, MessageKey> = {
  provider_unavailable: 'overview.reason.provider_unavailable',
  no_reference: 'overview.reason.no_reference',
  no_model: 'overview.reason.no_model',
  disabled: 'overview.reason.disabled',
  not_applicable: 'overview.reason.not_applicable',
  not_triggered: 'overview.reason.not_triggered',
};

const EXCLUDED_REASONS = new Set(['not_applicable', 'not_triggered']);

function engineTone(status: LedgerEntry['status']): Tone {
  return ({ checked: 'success', partial: 'warning', running: 'info', failed: 'danger', not_checked: '' } as const)[status] ?? '';
}

function reasonText({ t, formatNumber }: Ctx, reasons: [string, number][]): string {
  return reasons
    .filter(([, count]) => count > 0)
    .map(([key, count]) => `${formatNumber(count)} ${NOT_CHECKED_REASONS[key] ? t(NOT_CHECKED_REASONS[key]) : key}`)
    .join(', ');
}

/** Ghi chú engine dựng từ ledger; khi excluded > 0 phải nêu số đơn vị bị loại và applicability_version (contract LedgerEntry). */
function engineNote(ctx: Ctx, entry: LedgerEntry, stat: RunEngineStat | undefined): string {
  const { t, formatNumber: formatCount } = ctx;
  const unit = entry.unit;
  const parts = [t('overview.summary.engine.completed', { done: formatCount(entry.completed), total: formatCount(entry.eligible), unit })];
  if (stat) parts.unshift(t('overview.summary.engine.candidates', { n: formatCount(stat.candidates) }));
  if (entry.failed > 0) parts.push(t('overview.summary.engine.failed', { n: formatCount(entry.failed) }));
  if (entry.pending > 0) parts.push(t('overview.summary.engine.pending', { n: formatCount(entry.pending) }));
  const reasons = Object.entries((entry.not_checked_reasons ?? {}) as Record<string, number>);
  const notCheckedText = reasonText(ctx, reasons.filter(([key]) => !EXCLUDED_REASONS.has(key)));
  if (notCheckedText) parts.push(t('overview.summary.engine.notChecked', { reasons: notCheckedText }));
  if (entry.excluded > 0) {
    const excludedText = reasonText(ctx, reasons.filter(([key]) => EXCLUDED_REASONS.has(key))) || t('overview.summary.engine.outOfScope');
    parts.push(t('overview.summary.engine.excluded', { n: formatCount(entry.excluded), unit, reasons: excludedText, version: entry.applicability_version }));
  }
  return parts.join(' · ');
}

function QueryError({ query, label }: { query: QueryLike; label: string }) {
  const { t } = useI18n();
  return (
    <div className="lx-state--card" role="alert">
      <div className="lx-text-danger lx-mb-3">{label}: {errorMessage(query.error)}</div>
      <button type="button" className="lx-btn lx-btn--sm" onClick={() => void query.refetch()}>{t('overview.summary.retry')}</button>
    </div>
  );
}

function InlineError({ query }: { query: QueryLike }) {
  const { t } = useI18n();
  if (query.error instanceof ApiRequestError && query.error.status === 403) {
    return <span className="lx-hint">{t('overview.summary.noPermission')}</span>;
  }
  return (
    <span className="lx-hint" role="alert">
      <span className="lx-text-danger">{t('overview.summary.loadFailed')}</span>{' '}
      <button type="button" className="lx-btn lx-btn--sm" onClick={() => void query.refetch()}>{t('overview.summary.retry')}</button>
    </span>
  );
}

function HeaderActions() {
  const { t } = useI18n();
  return (
    <div className="lx-actions">
      <Link className="lx-btn" href="/reports">{t('overview.summary.viewReport')}</Link>
      <Link className="lx-btn lx-btn--primary" href="/review">{t('overview.summary.goReview')}</Link>
    </div>
  );
}

export function QualitySummary({ currentDataset, selectedRun, selectedTaskScope, onTaskScopeChange }: QualitySummaryProps) {
  const { t, formatNumber: formatCount, formatNumber } = useI18n();
  const ctx: Ctx = { t, formatNumber };
  const datasetId = currentDataset?.id ?? null;
  const latestRun = useLatestRun(selectedRun ? null : datasetId);
  const baseRun = selectedRun ?? latestRun.data ?? null;
  const runId = baseRun?.id ?? null;

  const runDetail = useRunDetail(runId);
  const gate = useRunGate(runId);
  const ledger = useRunLedger(runId);
  const candidates = useCandidateTotals(runId);
  const categories = useCandidateCategories(runId);
  const metrics = useRunMetrics(runId);
  const engines = useRunEngines(runId);
  const tasksQuality = useTasksQuality(runId);
  const riskQueue = useQueueSummary('risk', runId);
  const randomQueue = useQueueSummary('random', runId);
  const escalations = useEscalationTally(runId);
  const rework = useReworkCounts(runId !== null ? datasetId : null);
  const tasks = useDatasetTasks(datasetId);

  if (!currentDataset) {
    return <>
      <div className="lx-head">
        <div className="lx-head__text">
          <h1 className="lx-h1">{t('layout.nav.summary')}</h1>
          <p className="lx-lead">{t('overview.summary.noDatasetLead')}</p>
        </div>
        <HeaderActions />
      </div>
      <div className="lx-card lx-state--card-muted">
        <div>{t('overview.summary.noDatasetContext')}</div>
        <Link className="lx-btn lx-btn--sm lx-mt-3" href="/">{t('overview.summary.backHome')}</Link>
      </div>
    </>;
  }

  const run = runDetail.data ?? baseRun;
  const taskList = tasks.data ?? [];
  const jobCount = taskList.reduce((sum, task) => sum + task.jobs.length, 0);
  const jobsByTask = new Map(taskList.map(task => [task.cvat_task_id, task.jobs]));
  const coverage = gateCondition(gate.data, 'coverage');
  const critical = gateCondition(gate.data, 'open_critical_issues');
  const criticalCount = critical?.observed ?? null;
  const fixPending = rework.data?.fix_pending;
  const coverageFailed = coverage?.status === 'failed';
  const gateStatus = gate.data?.status;

  const lead = run
    ? t('overview.summary.leadRun', { name: currentDataset.name, run: run.id, snapshot: snapshotCode(run.snapshot_id) })
    : t('overview.summary.lead', { name: currentDataset.name });

  const jobRangeOf = (jobIds: number[]) => jobIds.length === 0 ? t('overview.summary.noJob')
    : jobIds.length === 1 ? `Job ${jobIds[0]}` : `Job ${Math.min(...jobIds)} – ${Math.max(...jobIds)}`;
  // B-3: gate theo Task chỉ để hiển thị, không thay Quality Gate của run (DEC-023).
  const taskRow = (key: number, scope: string, sub: string, jobs: string, frames: number, quality?: TaskQuality) => {
    const selected = selectedTaskScope === scope;
    return <tr key={key} tabIndex={0} aria-selected={selected} className={`lx-tr--clickable${selected ? ' is-selected' : ''}`} onClick={() => onTaskScopeChange?.(scope)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onTaskScopeChange?.(scope); } }}>
      <td><div className="lx-cell__main">{scope}</div><div className="lx-cell__sub">{sub}</div></td>
      <td className="r">{jobs}</td>
      <td className="r">{formatCount(frames)}</td>
      <td className={`r${quality?.coverage === null || quality?.coverage === undefined ? ' lx-subtle' : ''}`}>{quality ? percentText(quality.coverage) : '—'}</td>
      <td className={`r${quality ? '' : ' lx-subtle'}`}>{quality?.candidates !== undefined ? formatCount(quality.candidates) : '—'}</td>
      <td className={`r${quality ? '' : ' lx-subtle'}`}>{quality?.confirmed_issues !== undefined ? formatCount(quality.confirmed_issues) : '—'}</td>
      <td>{quality?.gate_status ? <span className={`lx-badge ${TASK_GATE[quality.gate_status].tone}`}>{t(TASK_GATE[quality.gate_status].labelKey)}</span> : <span className="lx-subtle">—</span>}</td>
    </tr>;
  };
  const taskHead = <thead><tr><th>Task</th><th className="r">Job</th><th className="r">Frame</th><th className="r">{t('common.term.coverage')}</th><th className="r">Candidate</th><th className="r">{t('overview.summary.col.confirmed')}</th><th>Gate</th></tr></thead>;

  // Có run: GET /api/runs/{id}/tasks-quality/ (frame, issue, tỷ lệ review theo Task của run), Job ghép từ tasks CVAT.
  // Chưa có run: chỉ có cấu trúc Task/Job/Frame từ GET /api/datasets/{id}/tasks/.
  const taskSection = (
    <section className="lx-card lx-main">
      <div className="lx-card__head"><h2 className="lx-h2">{t('overview.summary.byTask')}</h2><span className="lx-hint">{t('overview.summary.byTaskHint')}</span></div>
      {run ? (
        tasksQuality.isPending ? <div className="lx-state--card-muted">{t('overview.summary.tasksQualityLoading')}</div>
          : tasksQuality.isError ? <QueryError query={tasksQuality} label={t('overview.summary.tasksQualityError')} />
            : tasksQuality.data.length === 0 ? <div className="lx-state--card-muted">{t('overview.summary.tasksQualityEmpty')}</div>
              : <div className="lx-scroll"><table className="lx-table lx-table--min-640">{taskHead}<tbody>
                {tasksQuality.data.map(task => {
                  const jobs = jobsByTask.get(task.cvat_task_id);
                  const sub = [jobs ? jobRangeOf(jobs.map(job => job.cvat_job_id)) : null, t('overview.summary.taskIssues', { n: formatCount(task.issues) }), t('overview.summary.taskReviewed', { pct: percentText(task.reviewed_ratio) })].filter(Boolean).join(' · ');
                  return taskRow(task.cvat_task_id, `T-${task.cvat_task_id} · ${task.name}`, sub, jobs ? String(jobs.length) : '—', task.frames, task);
                })}
              </tbody></table></div>
      ) : tasks.isPending ? <div className="lx-state--card-muted">{t('overview.summary.tasksLoading')}</div>
        : tasks.isError ? <QueryError query={tasks} label={t('overview.summary.tasksError')} />
          : taskList.length === 0 ? <div className="lx-state--card-muted">{t('overview.summary.tasksEmpty')}</div>
            : <div className="lx-scroll"><table className="lx-table lx-table--min-640">{taskHead}<tbody>
              {taskList.map(task => taskRow(task.cvat_task_id, `T-${task.cvat_task_id} · ${task.name}`, jobRangeOf(task.jobs.map(job => job.cvat_job_id)), String(task.jobs.length), taskFrameCount(task)))}
            </tbody></table></div>}
    </section>
  );

  if (!selectedRun && (latestRun.isPending || latestRun.isError || latestRun.data === null)) {
    return <>
      <div className="lx-head">
        <div className="lx-head__text"><h1 className="lx-h1">{t('layout.nav.summary')}</h1><p className="lx-lead">{lead}</p></div>
        <HeaderActions />
      </div>
      {latestRun.isPending ? <div className="lx-card lx-state--card-muted">{t('overview.summary.runLoading')}</div>
        : latestRun.isError ? <div className="lx-card"><QueryError query={latestRun} label={t('overview.summary.runError')} /></div>
          : <div className="lx-card lx-state--card-muted">
            <div>{t('overview.summary.noRun')}</div>
            <Link className="lx-btn lx-btn--sm lx-mt-3" href="/analysis">{t('overview.summary.createFirstSnapshot')}</Link>
          </div>}
      <div className="lx-cols">{taskSection}</div>
    </>;
  }

  const queues = [
    { key: 'risk', label: t('overview.summary.queue.risk'), query: riskQueue },
    { key: 'random', label: t('overview.summary.queue.random'), query: randomQueue },
  ] as const;
  const confirmed = metrics.data ? confirmedIssueCount(metrics.data) : null;
  const callout = gate.isPending
    ? { tone: 'lx-callout--info', badge: '', label: t('overview.summary.gate.loading') }
    : gateStatus === 'failed' ? { tone: '', badge: 'lx-badge--danger', label: t('overview.summary.gate.blocked') }
      : gateStatus === 'passed' ? { tone: 'lx-callout--info', badge: 'lx-badge--success', label: t('overview.summary.gate.passed') }
        : { tone: 'lx-callout--warning', badge: '', label: t('overview.summary.gate.notChecked') };
  const calloutParts = [
    coverage ? t(coverageFailed ? 'overview.summary.callout.coverageFailed' : 'overview.summary.callout.coverage', { observed: percentText(coverage.observed), threshold: percentText(coverage.threshold) }) : null,
    criticalCount !== null ? t('overview.summary.callout.critical', { n: formatCount(criticalCount) }) : null,
    fixPending !== undefined ? t('overview.summary.callout.fixPending', { n: formatCount(fixPending) }) : null,
  ].filter(Boolean);
  const coverageWidth = coverage?.observed !== null && coverage?.observed !== undefined ? `${Math.min(100, coverage.observed * 100)}%` : '0%';

  return <>
    <div className="lx-head">
      <div className="lx-head__text"><h1 className="lx-h1">{t('layout.nav.summary')}</h1><p className="lx-lead">{lead}</p></div>
      <HeaderActions />
    </div>

    <div className={`lx-callout${callout.tone ? ` ${callout.tone}` : ''}`}>
      <span className={`lx-badge${callout.badge ? ` ${callout.badge}` : ''}`}>{callout.label}</span>
      <span className="lx-callout__text">
        {gate.isError ? <InlineError query={gate} /> : calloutParts.length ? `${calloutParts.join(' · ')}.` : '—'}
      </span>
      <Link className="lx-btn lx-btn--sm" href="/reports/gate">{t('overview.summary.viewGate')}</Link>
    </div>

    <div className="lx-grid lx-grid--4">
      <div className="lx-metric"><span className="lx-metric__k">{t('overview.summary.metric.frames')}</span>
        <span className="lx-metric__v">{metrics.isPending ? '…' : metrics.data ? formatCount(metrics.data.frames_total) : '—'}</span>
        <span className="lx-metric__n">{metrics.isError ? <InlineError query={metrics} /> : tasks.data ? t('overview.summary.metric.framesNote', { jobs: formatCount(jobCount), tasks: formatCount(taskList.length) }) : '—'}</span></div>
      <div className="lx-metric"><span className="lx-metric__k">{t('common.term.coverage')}</span>
        <span className={`lx-metric__v${coverageFailed ? ' is-warn' : ''}`}>{gate.isPending ? '…' : percentText(coverage?.observed)}</span>
        <div className={`lx-progress${coverageFailed ? ' lx-progress--warn' : ''}`} role="img" aria-label={t('overview.summary.coverageAria', { pct: percentText(coverage?.observed) })}><i style={{ width: coverageWidth }} /></div>
        <span className="lx-metric__n">{gate.isError ? <InlineError query={gate} /> : t('overview.summary.metric.threshold', { pct: percentText(coverage?.threshold) })}</span></div>
      <div className="lx-metric"><span className="lx-metric__k">{t('common.term.candidateIssue')}</span>
        <span className="lx-metric__v">{categories.isPending ? '…' : categories.data ? formatCount(categories.data.total) : candidates.data ? formatCount(candidates.data.dedup) : '—'}</span>
        <span className="lx-metric__n">{categories.isError && candidates.isError ? <InlineError query={categories} />
          : candidates.data?.raw !== null && candidates.data?.raw !== undefined ? t('overview.summary.metric.candidatesRaw', { raw: formatCount(candidates.data.raw), dedup: formatCount(candidates.data.dedup) })
            : t('overview.summary.metric.candidatesNoRaw')}</span></div>
      {/* Lỗi đã xác nhận = issue ở trạng thái confirmed trở đi (issues_by_state của GET /api/runs/{id}/metrics/). */}
      <div className="lx-metric"><span className="lx-metric__k">{t('overview.summary.col.confirmedIssues')}</span>
        <span className="lx-metric__v">{metrics.isPending ? '…' : confirmed === null ? '—' : formatCount(confirmed)}</span>
        <span className={`lx-metric__n${criticalCount ? ' is-bad' : ''}`}>{metrics.isError ? <InlineError query={metrics} /> : criticalCount !== null ? t('overview.summary.callout.critical', { n: formatCount(criticalCount) }) : t('overview.summary.metric.issuesInRun', { n: formatCount(metrics.data?.issues_total) })}</span></div>
    </div>

    <div className="lx-cols">
      <section className="lx-card lx-main">
        <div className="lx-card__head"><h2 className="lx-h2">{t('overview.summary.engines')}</h2><Link className="lx-link lx-link-sm" href="/analysis/history">{t('overview.summary.viewHistory')}</Link></div>
        {ledger.isPending ? <div className="lx-state--card-muted">{t('overview.summary.ledgerLoading')}</div>
          : ledger.isError ? <QueryError query={ledger} label={t('overview.summary.ledgerError')} />
            : ledger.data.length === 0 ? <div className="lx-state--card-muted">{t('overview.summary.ledgerEmpty')}</div>
              : <div className="lx-scroll"><table className="lx-table"><thead><tr><th>Engine</th><th>{t('overview.summary.col.status')}</th><th className="r">{t('common.term.coverage')}</th><th>{t('overview.summary.col.note')}</th></tr></thead><tbody>
                {ledger.data.map(entry => {
                  const tone = engineTone(entry.status);
                  return <tr key={entry.engine}><td className="lx-cell__main">{ENGINE_LABELS[entry.engine] ? t(ENGINE_LABELS[entry.engine]) : entry.engine}</td><td><span className={`lx-badge${tone ? ` lx-badge--${tone}` : ''}`}>{t(engineStatusLabel[entry.status])}</span></td><td className={`r${entry.coverage === null ? ' lx-subtle' : ''}`}>{percentText(entry.coverage)}</td><td className="lx-muted">{engineNote(ctx, entry, engines.data?.find(stat => stat.engine === entry.engine))}</td></tr>;
                })}
              </tbody></table></div>}
      </section>

      <section className="lx-card lx-side">
        <div className="lx-card__head"><h2 className="lx-h2">{t('overview.summary.reviewVolume')}</h2><Link className="lx-link lx-link-sm" href="/review">{t('overview.summary.openQueue')}</Link></div>
        <div className="lx-card__body lx-stack lx-stack--14">
          {queues.map(({ key, label, query }) => {
            const total = query.data?.total ?? 0;
            const reviewed = query.data ? reviewedCount(query.data) : 0;
            return <div className="lx-stack" style={{ gap: 6 }} key={key}>
              <div className="lx-row lx-row--between"><span>{label}</span><b className="lx-num">{query.isPending ? '…' : query.data ? formatCount(total) : '—'}</b></div>
              <div className="lx-progress"><i style={{ width: `${total ? reviewed / total * 100 : 0}%` }} /></div>
              {query.isError ? <InlineError query={query} /> : <span className="lx-hint">{query.isPending ? t('overview.summary.loading') : query.data ? t('overview.summary.reviewedOf', { reviewed: formatCount(reviewed), total: formatCount(total) }) : t('overview.summary.noQueue')}</span>}
            </div>;
          })}
          <div className="lx-stack" style={{ gap: 6 }}>
            <div className="lx-row lx-row--between"><span>{t('overview.summary.escalated')}</span><b className="lx-num">{escalations.isPending ? '…' : escalations.data ? `${escalations.data.hasMore ? '≥ ' : ''}${formatCount(escalations.data.loaded)}` : '—'}</b></div>
            <div className="lx-progress"><i style={{ width: '0%' }} /></div>
            {escalations.isError ? <InlineError query={escalations} /> : <span className="lx-hint">{t('overview.summary.escalatedHint')}</span>}
          </div>
          <div className="lx-row lx-row--between lx-row--border-top lx-pt-1"><span className="lx-muted">{t('overview.summary.processed')}</span><b className="lx-num">{metrics.isPending ? '…' : metrics.data ? formatCount(metrics.data.frames_reviewed) : '—'}</b></div>
          {/* GET /api/runs/{id}/review-volume/ (MBE-06): frame đã review và quyết định theo ngày hoặc tuần. */}
          <ReviewVolumeChart runId={runId} />
        </div>
      </section>
    </div>

    <div className="lx-cols">
      {taskSection}
      <section className="lx-card lx-side">
        <div className="lx-card__head"><h2 className="lx-h2">{t('overview.summary.byFamily')}</h2></div>
        {/* GET /api/runs/{id}/candidate-categories/ (MBE-06): số candidate theo IssueFamily. */}
        {categories.isPending ? <div className="lx-state--card-muted">{t('overview.summary.familyLoading')}</div>
          : categories.isError ? <QueryError query={categories} label={t('overview.summary.familyError')} />
            : categories.data.categories.length === 0 ? <div className="lx-state--card-muted">{t('overview.summary.familyEmpty')}</div>
              : <div className="lx-card__body lx-stack lx-stack--12">
                {categories.data.categories.map(category => {
                  const max = Math.max(...categories.data.categories.map(row => row.count));
                  return <div className="lx-bar" key={category.family}><span>{FAMILY_LABEL_KEYS[category.family] ? t(FAMILY_LABEL_KEYS[category.family]) : category.family}</span><div className="lx-bar__t"><i style={{ width: `${max ? category.count / max * 100 : 0}%` }} /></div><span className="lx-bar__n">{formatCount(category.count)}</span></div>;
                })}
              </div>}
      </section>
    </div>
  </>;
}

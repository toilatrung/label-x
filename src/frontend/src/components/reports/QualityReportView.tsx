'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/auth-context';
import { errorMessage } from '@/lib/api/errors';
import { useI18n, useT, type MessageKey } from '@/lib/i18n';
import { NotConnectedNotice } from '@/components/ui/NotConnectedNotice';
import { ReportRunPicker, useSelectedRunId } from '@/components/reports/ReportRunPicker';
import { useDatasets, useSnapshot } from '@/lib/snapshots/queries';
import { useRunGate, useRunReport } from '@/lib/reports/queries';
import {
  createReportExport, EXPORT_FORMATS, EXPORT_STATUS_KEYS, ISSUE_FAMILY_KEYS, newIdempotencyKey,
  OPEN_CONFIRMED_STATES, percent, requiredCoverage, sourceReasonLabel,
  type GateResult, type ReportExport, type ReportExportFormat, type RunReport,
} from '@/lib/reports/api';

type Tab = 'summary' | 'class' | 'cause';
const TABS: ReadonlyArray<[Tab, MessageKey]> = [['summary', 'reports.report.tab.summary'], ['class', 'reports.report.tab.class'], ['cause', 'reports.report.tab.cause']];
const DASH = <span className="lx-subtle">—</span>;

const GATE_BADGE: Record<GateResult['status'], { tone: string; label: MessageKey }> = {
  failed: { tone: 'danger', label: 'reports.report.gate.failed' },
  passed: { tone: 'success', label: 'reports.report.gate.passed' },
  not_checked: { tone: '', label: 'reports.report.gate.not_checked' },
};

function badgeClass(tone: string) {
  return `lx-badge${tone ? ` lx-badge--${tone}` : ''}`;
}

/** Tên Dataset và số task/job của run lấy từ snapshot thật của báo cáo. */
function useReportScope(report: RunReport | undefined) {
  const t = useT();
  const { session } = useAuth();
  const snapshot = useSnapshot(session?.user.id, report?.snapshot_id ?? null);
  const datasets = useDatasets(session?.user.id);
  const datasetId = snapshot.data?.dataset_id ?? null;
  const dataset = datasets.data?.pages.flatMap((p) => p.results ?? []).find((d) => d.id === datasetId);
  const jobs = snapshot.data?.jobs ?? [];
  return {
    datasetName: dataset ? dataset.name : datasetId !== null ? t('reports.report.datasetId', { id: datasetId }) : null,
    tasks: snapshot.data ? new Set(jobs.map((j) => j.cvat_task_id)).size : null,
    jobs: snapshot.data ? jobs.length : null,
  };
}

function ExportStatus({ exports }: { exports: ReportExport[] }) {
  const t = useT();
  if (exports.length === 0) return null;
  return (
    <span className="lx-hint" aria-live="polite">
      {exports.map((e, i) => (
        <React.Fragment key={e.id}>
          {i > 0 && ' · '}
          {e.format.toUpperCase()}:{' '}
          {e.status === 'completed' && e.download_url
            ? <a className="lx-link" href={e.download_url} target="_blank" rel="noopener noreferrer">{t('reports.report.download')}</a>
            : <>{t(EXPORT_STATUS_KEYS[e.status])}{e.error ? ` (${e.error})` : ''}</>}
        </React.Fragment>
      ))}
    </span>
  );
}

export function QualityReportHeader() {
  const { t, formatDate } = useI18n();
  const runId = useSelectedRunId();
  const { session } = useAuth();
  const client = useQueryClient();
  const report = useRunReport(runId);
  const gate = useRunGate(runId);
  const scope = useReportScope(report.data);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [requested, setRequested] = useState<ReportExport | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const onPointer = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onPointer); };
  }, [open]);

  async function requestExport(format: ReportExportFormat) {
    if (runId === null) return;
    setOpen(false); setBusy(true); setExportError(null); setRequested(null);
    try {
      const created = await createReportExport(runId, format, newIdempotencyKey());
      setRequested(created);
      await client.invalidateQueries({ queryKey: ['run-report', session?.user.id, runId] });
    } catch (err) { setExportError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  const data = report.data;
  const badge = gate.data ? GATE_BADGE[gate.data.status] : null;
  const created = data?.generated_at ? formatDate(data.generated_at) : null;
  return (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('layout.flow.reports.report')}</h1>
        <p className="lx-lead">
          {data
            ? <>{scope.datasetName ?? t('reports.report.snapshotId', { id: data.snapshot_id })} · {t('reports.qcRun')} <span className="lx-mono">#QC-{data.run_id}</span>{created ? t('reports.report.createdOn', { date: created }) : ''}. </>
            : runId === null ? `${t('reports.report.chooseRun')} ` : null}
          {t('reports.report.leadRule')}
        </p>
      </div>
      <div className="lx-actions lx-actions--rel" ref={menuRef}>
        {badge && <span className={badgeClass(badge.tone)}>{t(badge.label)}</span>}
        <button type="button" className="lx-btn" aria-haspopup="menu" aria-expanded={open} disabled={runId === null || busy} onClick={() => setOpen(!open)}>
          {busy ? t('reports.sending') : t('reports.report.export')}
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>
        </button>
        {open && (
          <div className="lx-menu lx-menu--end lx-menu--right" role="menu">
            {EXPORT_FORMATS.map((f) => (
              <button key={f.key} type="button" className="lx-menu__item" role="menuitem" onClick={() => void requestExport(f.key)}>
                <span className="lx-menu__t">{f.label}</span><span className="lx-menu__d">{t(f.noteKey)}</span>
              </button>
            ))}
          </div>
        )}
        {requested && (
          <span className="lx-hint" aria-live="polite">
            {t('reports.report.exportRequestedBefore', { format: requested.format.toUpperCase() })}<span className="lx-mono">#{requested.id}</span>{t('reports.report.exportRequestedAfter', { status: t(EXPORT_STATUS_KEYS[requested.status]) })}
          </span>
        )}
        {exportError && <span className="lx-hint" role="alert">{exportError}</span>}
        {data && <ExportStatus exports={data.exports} />}
      </div>
    </div>
  );
}

function Metric({ label, value, note, tone = '' }: { label: string; value: React.ReactNode; note: React.ReactNode; tone?: string }) {
  return (
    <div className="lx-metric">
      <span className="lx-metric__k">{label}</span>
      <span className={`lx-metric__v${tone ? ` ${tone}` : ''}`}>{value}</span>
      <span className="lx-metric__n">{note}</span>
    </div>
  );
}

function ReportMetrics({ report, gate, gateError }: { report: RunReport; gate: GateResult | undefined; gateError: boolean }) {
  const { t, locale, formatNumber } = useI18n();
  const scope = useReportScope(report);
  const m = report.metrics;
  const coverage = requiredCoverage(report.engine_coverage);
  const coverageRule = gate?.conditions.find((c) => c.name === 'coverage');
  const critical = gate?.conditions.find((c) => c.name === 'open_critical_issues');
  const rework = gate?.conditions.find((c) => c.name === 'rework_verified');
  const openConfirmed = OPEN_CONFIRMED_STATES.reduce((sum, s) => sum + (m.issues_by_state[s] ?? 0), 0);
  const gateNote = gateError ? t('reports.report.gateLoadFailed') : t('reports.gate.loading');
  let coverageNote = gateNote;
  if (coverageRule) coverageNote = t('reports.report.coverageRequired', { value: percent(coverageRule.threshold, 0, locale) });
  else if (coverage === null) coverageNote = t('reports.report.noEligible');
  else if (gate) coverageNote = t('reports.report.requiredEngines');
  let criticalNote = gateNote;
  if (critical && critical.observed !== null && critical.observed !== undefined) criticalNote = t('reports.report.ofWhichCritical', { n: critical.observed });
  else if (gate) criticalNote = t('reports.report.noCriticalData');
  let reworkNote = gateNote;
  if (rework) reworkNote = t('reports.report.reworkByGate');
  else if (gate) reworkNote = t('reports.report.noReworkCondition');
  return (
    <div className="lx-grid lx-grid--4">
      <Metric label={t('reports.report.metric.frames')} value={formatNumber(m.frames_total)}
        note={scope.tasks !== null ? t('reports.report.tasksJobs', { tasks: scope.tasks, jobs: scope.jobs }) : t('reports.report.snapshotId', { id: report.snapshot_id })} />
      <Metric label="Coverage" value={percent(coverage, 1, locale) ?? DASH} note={coverageNote}
        tone={coverage !== null && coverageRule && coverage < coverageRule.threshold ? 'is-warn' : ''} />
      <Metric label={t('reports.report.metric.openConfirmed')} value={formatNumber(openConfirmed)} note={criticalNote}
        tone={openConfirmed > 0 ? 'is-bad' : ''} />
      <Metric label={t('reports.report.metric.rework')} value={(rework && percent(rework.observed, 1, locale)) ?? DASH} note={reworkNote} />
    </div>
  );
}

function ExcludedNotice({ report }: { report: RunReport }) {
  const t = useT();
  const excluded = report.engine_coverage.filter((e) => e.excluded > 0);
  if (excluded.length === 0) return null;
  const reasons = (r: Record<string, number>) =>
    Object.entries(r).filter(([k]) => k === 'not_applicable' || k === 'not_triggered').map(([k, v]) => `${k} ${v}`).join(', ');
  return (
    <p className="lx-callout lx-callout--warning lx-callout--compact lx-m-0">
      {t('reports.report.excludedPrefix')}{' '}
      {excluded.map((e) => t('reports.report.excludedItem', { engine: e.engine, excluded: e.excluded, unit: e.unit, reasons: reasons(e.not_checked_reasons) || t('reports.report.unknownReason'), version: e.applicability_version })).join('; ')}.
    </p>
  );
}

function FamilyBars({ byFamily }: { byFamily: Record<string, number> }) {
  const t = useT();
  const rows = Object.entries(byFamily).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] ?? 0;
  if (rows.length === 0) return <p className="lx-muted lx-m-0 lx-text-13">{t('reports.report.noIssues')}</p>;
  return (
    <>
      {rows.map(([family, count]) => (
        <div key={family} className="lx-bar">
          <span>{ISSUE_FAMILY_KEYS[family] ? t(ISSUE_FAMILY_KEYS[family]) : family}</span>
          <div className="lx-bar__t"><i style={{ width: `${Math.round((count / max) * 100)}%` }} /></div>
          <span className="lx-bar__n">{count}</span>
        </div>
      ))}
    </>
  );
}

export function QualityReportBody() {
  const t = useT();
  const runId = useSelectedRunId();
  const report = useRunReport(runId);
  const gate = useRunGate(runId);
  const [tab, setTab] = useState<Tab>('summary');
  const data = report.data;
  const viaSource = data && data.source_run_id !== data.run_id;
  return (
    <>
      <section className="lx-card" aria-label={t('reports.picker.choose')}>
        <div className="lx-card__body"><ReportRunPicker /></div>
      </section>
      {runId === null && <p className="lx-muted lx-m-0">{t('reports.report.chooseRun')}</p>}
      {report.isLoading && <p className="lx-m-0">{t('reports.report.loadingReport')}</p>}
      {report.isError && (
        <div className="lx-row" role="alert">
          <span>{errorMessage(report.error)}</span>
          <button type="button" className="lx-btn lx-btn--sm" onClick={() => void report.refetch()}>{t('reports.retry')}</button>
        </div>
      )}
      {data && (
        <>
          {viaSource && (
            <p className="lx-callout lx-callout--warning lx-callout--compact lx-m-0">
              {t('reports.report.viaBefore')}<span className="lx-mono">#QC-{data.source_run_id}</span>{t('reports.report.viaAfter', { reason: sourceReasonLabel(data.source_reason, t) })}
            </p>
          )}
          <ReportMetrics report={data} gate={gate.data} gateError={gate.isError} />
          {gate.isError && (
            <div className="lx-row" role="alert">
              <span>{t('reports.report.gateLoadFailedWith', { error: errorMessage(gate.error) })}</span>
              <button type="button" className="lx-btn lx-btn--sm" onClick={() => void gate.refetch()}>{t('reports.retry')}</button>
            </div>
          )}
          <ExcludedNotice report={data} />

          <section className="lx-card" aria-label={t('reports.report.details')}>
            <div className="lx-tabs lx-tabs--inset" role="tablist">
              {TABS.map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={tab === key} className={`lx-tab${tab === key ? ' is-active' : ''}`} onClick={() => setTab(key)}>{t(label)}</button>
              ))}
            </div>

            {tab === 'summary' && (
              <div className="lx-card__body lx-cols">
                <div className="lx-main lx-stack lx-stack--3">
                  <h2 className="lx-h2">{t('reports.report.byFamily')}</h2>
                  <span className="lx-hint">{t('reports.report.byFamilyHint', { n: data.metrics.issues_total })}</span>
                  <FamilyBars byFamily={data.metrics.issues_by_family} />
                </div>
                <div className="lx-side lx-stack lx-stack--3">
                  <h2 className="lx-h2">{t('reports.report.confusedPairs')}</h2>
                  {/* TODO(backend): RunReport chưa có cặp nhãn bị nhầm (contract MBE-03 không có trường này). */}
                  <NotConnectedNotice detail={t('reports.report.noPairs')} />
                </div>
              </div>
            )}

            {tab === 'class' && (
              <>
                <div className="lx-card__body">
                  {/* TODO(backend): RunReport chưa có chỉ số theo lớp (Intersection over Union, Precision, Recall, lỗi theo lớp). */}
                  <NotConnectedNotice detail={t('reports.report.noClassMetrics')} />
                </div>
                <div className="lx-scroll">
                  <table className="lx-table lx-table--min-700">
                    <thead><tr><th>{t('reports.report.col.class')}</th><th>{t('reports.report.col.shape')}</th><th className="r">{t('reports.report.col.iou')}</th><th className="r">Precision</th><th className="r">Recall</th><th className="r">{t('reports.report.col.confirmed')}</th></tr></thead>
                    <tbody><tr><td colSpan={6} className="lx-muted">{t('reports.report.noClassData')}</td></tr></tbody>
                  </table>
                </div>
                <div className="lx-card__foot"><span>{t('reports.report.classFoot')}</span></div>
              </>
            )}

            {tab === 'cause' && (
              <>
                <div className="lx-card__body">
                  {/* TODO(backend): RunReport chưa có nhóm nguyên nhân gốc và đề xuất. */}
                  <NotConnectedNotice detail={t('reports.report.noCause')} />
                </div>
                <div className="lx-scroll">
                  <table className="lx-table lx-table--min-640">
                    <thead><tr><th>{t('reports.report.col.cause')}</th><th className="r">{t('reports.report.col.errors')}</th><th>{t('reports.report.col.suggestion')}</th></tr></thead>
                    <tbody><tr><td colSpan={3} className="lx-muted">{t('reports.report.noCauseData')}</td></tr></tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}

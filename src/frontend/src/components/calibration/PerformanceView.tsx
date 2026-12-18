'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/auth-context';
import { hasDatasetPermission } from '@/lib/auth/roles';
import { errorMessage } from '@/lib/api/errors';
import { useI18n, useT, type MessageKey, type TFunction } from '@/lib/i18n';
import { getRun } from '@/lib/execution/api';
import { NotConnectedNotice } from '@/components/ui/NotConnectedNotice';
import { SampleDataBadge } from '@/components/ui/SampleDataBadge';
import { ACTIVE_CALIBRATIONS, PERF_BENCHMARK_STREAM } from '@/lib/calibration/sample-data';
import {
  createEvaluation, getEffectivenessReport, getEvaluation, listEvaluations, listReferences, newIdempotencyKey, percent, sourceReasonLabel,
  type Evaluation, type MetricValue,
} from '@/lib/reports/api';

const EVALUATION_STATUS: Record<Evaluation['status'], { tone: string; label: MessageKey }> = {
  queued: { tone: 'info', label: 'calibration.performance.status.queued' },
  running: { tone: 'info', label: 'calibration.performance.status.running' },
  completed: { tone: 'success', label: 'calibration.performance.status.completed' },
  failed: { tone: 'danger', label: 'calibration.performance.status.failed' },
  insufficient_sample: { tone: 'warning', label: 'calibration.performance.insufficient' },
};

function badgeClass(tone: string) {
  return `lx-badge${tone ? ` lx-badge--${tone}` : ''}`;
}

function useEvaluationId(): number | null {
  const value = Number(useSearchParams().get('evaluation'));
  return Number.isInteger(value) && value > 0 ? value : null;
}

function useEvaluation(id: number | null) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ['kpi-evaluation', session?.user.id, id],
    queryFn: ({ signal }) => getEvaluation(id!, signal),
    enabled: id !== null && !!session,
    retry: false,
    refetchInterval: (q) => q.state.data && ['queued', 'running'].includes(q.state.data.status) ? 3000 : false,
  });
}

function metricText(t: TFunction, m: MetricValue | undefined): { value: string; tone: string } {
  if (!m) return { value: '—', tone: '' };
  if (m.status === 'insufficient_sample') return { value: t('calibration.performance.insufficient'), tone: 'is-warn' };
  if (m.status !== 'computed' || m.value === null || m.value === undefined) return { value: t('calibration.performance.notChecked'), tone: '' };
  return { value: percent(m.value) ?? '—', tone: '' };
}

/** Danh sách KPI evaluation và reference đã khoá của Dataset đang chọn (GET /api/evaluations/, /api/references/). */
function useScopeOptions() {
  const { session, datasetId } = useAuth();
  const canList = hasDatasetPermission(session, datasetId, (role) => ['qa_lead', 'super_admin', 'product_owner'].includes(role));
  const enabled = !!session && datasetId !== null && canList;
  const evaluations = useQuery({
    queryKey: ['kpi-evaluations', session?.user.id, datasetId],
    queryFn: ({ signal }) => listEvaluations(datasetId!, signal), enabled, retry: false,
  });
  const references = useQuery({
    queryKey: ['kpi-references', session?.user.id, datasetId],
    queryFn: ({ signal }) => listReferences(datasetId!, signal), enabled, retry: false,
  });
  return { enabled, datasetId, evaluations, references };
}

export function PerformanceHeader() {
  const { t, formatDateTime } = useI18n();
  const id = useEvaluationId();
  const evaluation = useEvaluation(id);
  const ev = evaluation.data;
  const router = useRouter();
  const pathname = usePathname();
  const { enabled, datasetId, evaluations, references } = useScopeOptions();
  // undefined: theo reference của evaluation đang xem; null: mọi reference.
  const [referenceFilter, setReferenceFilter] = useState<number | null | undefined>(undefined);
  const reference = referenceFilter === undefined ? ev?.reference_id ?? null : referenceFilter;
  const rows = (evaluations.data?.results ?? []).filter((row) => reference === null || row.reference_id === reference);
  const show = (next: number) => router.replace(`${pathname}?evaluation=${next}`);
  const placeholder = (query: { isPending: boolean; isError: boolean }, empty: string) =>
    !enabled ? (datasetId === null ? t('calibration.performance.noDataset') : t('calibration.performance.noAccess')) : query.isPending ? t('calibration.performance.loading') : query.isError ? t('calibration.performance.loadFailed') : empty;
  return (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('calibration.performance.title')}</h1>
        <p className="lx-lead">{t('calibration.performance.lead')}</p>
      </div>
      <div className="lx-actions">
        <select className="lx-select lx-select--inline" aria-label={t('calibration.performance.scope')} value={id ?? ''}
          disabled={!evaluations.isSuccess} title={evaluations.isError ? errorMessage(evaluations.error) : undefined}
          onChange={(event) => { if (event.target.value) show(Number(event.target.value)); }}>
          <option value="">{evaluations.isSuccess ? (rows.length ? t('calibration.performance.scopePick') : t('calibration.performance.noEvaluation')) : t('calibration.performance.scopePrefix', { state: placeholder(evaluations, '') })}</option>
          {id !== null && ev && !rows.some((row) => row.id === id) && <option value={id}>{t('calibration.performance.runEvaluation', { run: ev.run_id, id })}</option>}
          {rows.map((row) => <option key={row.id} value={row.id}>{t('calibration.performance.runEvaluation', { run: row.run_id, id: row.id })} · {formatDateTime(row.created_at)}</option>)}
        </select>
        <select className="lx-select lx-select--inline" aria-label="Benchmark" value={reference ?? ''}
          disabled={!references.isSuccess} title={references.isError ? errorMessage(references.error) : undefined}
          onChange={(event) => {
            const next = event.target.value ? Number(event.target.value) : null;
            setReferenceFilter(next);
            const first = evaluations.data?.results.find((row) => next === null || row.reference_id === next);
            if (first && first.id !== id) show(first.id);
          }}>
          <option value="">{references.isSuccess ? t('calibration.performance.allReferences') : t('calibration.performance.referencePrefix', { state: placeholder(references, '') })}</option>
          {reference !== null && !references.data?.results.some((row) => row.id === reference) && <option value={reference}>Reference #{reference}</option>}
          {(references.data?.results ?? []).map((row) => <option key={row.id} value={row.id}>Reference #{row.id} · Snapshot #{row.snapshot_id} · {row.mapping_version}</option>)}
        </select>
      </div>
    </div>
  );
}

function EvaluationSource({ current }: { current: number | null }) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const { session, datasetId } = useAuth();
  const [lookup, setLookup] = useState(current ? String(current) : '');
  const [runId, setRunId] = useState('');
  const [referenceId, setReferenceId] = useState('');
  const { references, evaluations } = useScopeOptions();
  const [scoreVersion, setScoreVersion] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canCreate = hasDatasetPermission(session, datasetId, (role) => ['qa_lead', 'super_admin', 'product_owner'].includes(role));
  const show = (id: number) => router.replace(`${pathname}?evaluation=${id}`);
  const lookupId = Number(lookup);
  const run = Number(runId);
  const reference = Number(referenceId);
  const ready = run > 0 && reference > 0 && scoreVersion.trim() !== '' && !busy;

  async function create() {
    if (!ready) return;
    setBusy(true); setError(null);
    try {
      const detail = await getRun(run);
      const ev = await createEvaluation({ snapshot_id: detail.snapshot_id, run_id: run, reference_id: reference,
        score_version: scoreVersion.trim(), parameters: {} }, key);
      setKey(newIdempotencyKey());
      setLookup(String(ev.id));
      void evaluations.refetch();
      show(ev.id);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <section className="lx-card" aria-label={t('calibration.performance.source')}>
      <div className="lx-card__head"><h2 className="lx-h2">{t('calibration.performance.source')}</h2><span className="lx-hint">{t('calibration.performance.sourceHint')}</span></div>
      <div className="lx-card__body lx-grid lx-grid--2">
        <form className="lx-stack lx-stack--2" onSubmit={(e) => { e.preventDefault(); if (lookupId > 0) show(lookupId); }}>
          <div className="lx-field">
            <label className="lx-label" htmlFor="evaluation-id">{t('calibration.performance.evaluationId')}</label>
            <input id="evaluation-id" className="lx-input" inputMode="numeric" value={lookup} onChange={(e) => setLookup(e.target.value.replace(/\D/g, ''))} />
          </div>
          <div><button type="submit" className="lx-btn" disabled={!(lookupId > 0)}>{t('calibration.performance.view')}</button></div>
        </form>
        {canCreate ? (
          <form className="lx-stack lx-stack--2" onSubmit={(e) => { e.preventDefault(); void create(); }}>
            <div className="lx-grid lx-grid--2">
              <div className="lx-field">
                <label className="lx-label" htmlFor="evaluation-run">{t('layout.ctx.run')}</label>
                <input id="evaluation-run" className="lx-input" inputMode="numeric" value={runId} onChange={(e) => setRunId(e.target.value.replace(/\D/g, ''))} />
              </div>
              <div className="lx-field">
                <label className="lx-label" htmlFor="evaluation-reference">{t('calibration.performance.lockedReference')}</label>
                <select id="evaluation-reference" className="lx-select" value={referenceId} disabled={!references.isSuccess}
                  title={references.isError ? errorMessage(references.error) : undefined} onChange={(e) => setReferenceId(e.target.value)}>
                  <option value="">{references.isPending ? t('calibration.performance.loading') : references.isError ? t('calibration.performance.loadFailed') : references.data?.results.length ? t('calibration.performance.pickReference') : t('calibration.performance.noReference')}</option>
                  {(references.data?.results ?? []).map((row) => <option key={row.id} value={row.id}>Reference #{row.id} · Snapshot #{row.snapshot_id} · {row.mapping_version}</option>)}
                </select>
              </div>
            </div>
            <div className="lx-field">
              <label className="lx-label" htmlFor="evaluation-score">{t('common.term.scoreVersion')}</label>
              <input id="evaluation-score" className="lx-input" value={scoreVersion} onChange={(e) => setScoreVersion(e.target.value)} />
            </div>
            <div><button type="submit" className="lx-btn lx-btn--primary" disabled={!ready}>{busy ? t('calibration.performance.submitting') : t('calibration.performance.run')}</button></div>
            {error && <p role="alert" className="lx-callout lx-callout--compact lx-m-0">{error}</p>}
          </form>
        ) : (
          <p className="lx-muted lx-m-0 lx-text-13">{t('calibration.performance.roleOnly')}</p>
        )}
      </div>
    </section>
  );
}

export function PerformanceBody() {
  const { session } = useAuth();
  const { t, formatDateTime } = useI18n();
  const id = useEvaluationId();
  const evaluation = useEvaluation(id);
  const ev = evaluation.data;
  const report = useQuery({
    queryKey: ['kpi-report', session?.user.id, id],
    queryFn: ({ signal }) => getEffectivenessReport(id!, signal),
    enabled: !!ev && !['queued', 'running'].includes(ev.status),
    retry: false,
  });
  const rep = report.data;
  const metrics = rep?.metrics ?? ev?.metrics ?? undefined;
  const agreement = metrics?.['G-3'];
  const residual = metrics?.['G-4'];
  const precision = metrics?.['P-1'];
  const coverage = metrics?.['C-1'];
  const p = metricText(t, precision);
  const c = metricText(t, coverage);
  const coverageProgress = coverage?.status === 'computed' && coverage.value != null ? Math.max(0, Math.min(100, coverage.value * 100)) : null;
  const a = metricText(t, agreement);
  const r = metricText(t, residual);
  const waitingNote = id === null ? t('calibration.performance.pickToView') : evaluation.isLoading ? t('calibration.performance.loading') : '';
  const streams = rep ? [
    { name: t('calibration.audit.tab.random'), q: rep.random_queue, use: t('calibration.performance.randomUse') },
    { name: t('calibration.audit.tab.risk'), q: rep.risk_queue, use: t('calibration.performance.riskUse') },
  ] : [];
  const num = (v: unknown) => (typeof v === 'number' ? v : 0);

  return (
    <>
      <EvaluationSource key={id ?? 'none'} current={id} />
      {evaluation.isError && (
        <div className="lx-callout lx-row" role="alert">
          <span>{errorMessage(evaluation.error)}</span>
          <button type="button" className="lx-btn lx-btn--sm" onClick={() => void evaluation.refetch()}>{t('calibration.common.retry')}</button>
        </div>
      )}
      {report.isError && (
        <div className="lx-callout lx-row" role="alert">
          <span>{errorMessage(report.error)}</span>
          <button type="button" className="lx-btn lx-btn--sm" onClick={() => void report.refetch()}>{t('calibration.common.retry')}</button>
        </div>
      )}
      {ev && (
        <div className="lx-row lx-text-13">
          <span className={badgeClass(EVALUATION_STATUS[ev.status].tone)}>{t(EVALUATION_STATUS[ev.status].label)}</span>
          <span className="lx-muted">{t('calibration.performance.evaluation')} <span className="lx-mono">#{ev.id}</span> · Snapshot <span className="lx-mono">#{ev.snapshot_id}</span> · Score {ev.score_version} · Leakage {ev.leakage_check ?? 'not_checked'} · {formatDateTime(ev.created_at)}</span>
          {rep && <span className="lx-muted">· {t('calibration.performance.operatingRun')} <span className="lx-mono">#QC-{rep.source_run_id}</span> ({sourceReasonLabel(rep.source_reason)})</span>}
        </div>
      )}

      <div className="lx-grid lx-grid--4">
        <div className="lx-metric">
          <span className="lx-metric__k">{t('calibration.performance.m.agreement')}</span>
          <span className={`lx-metric__v${a.tone ? ` ${a.tone}` : ''}`}>{a.value}</span>
          <span className="lx-metric__n">{agreement ? t('calibration.performance.m.agreementNote', { n: agreement.sample_size, method: agreement.method }) : waitingNote}</span>
        </div>
        <div className="lx-metric">
          <span className="lx-metric__k">{t('calibration.performance.m.precision')}</span>
          <span className={`lx-metric__v${p.tone ? ` ${p.tone}` : ''}`}>{p.value}</span>
          <span className="lx-metric__n">{precision ? t('calibration.performance.m.precisionNote', { n: precision.sample_size, method: precision.method }) : waitingNote}</span>
        </div>
        <div className="lx-metric">
          <span className="lx-metric__k">{t('calibration.performance.m.residual')}</span>
          <span className={`lx-metric__v${r.tone ? ` ${r.tone}` : ''}${residual?.status === 'computed' && (residual.value ?? 0) > 0.05 ? ' is-warn' : ''}`}>{r.value}</span>
          <span className="lx-metric__n">{residual ? t('calibration.performance.m.residualNote', { n: residual.sample_size, method: residual.method }) : waitingNote}</span>
        </div>
        <div className="lx-metric">
          <span className="lx-metric__k">{t('calibration.performance.m.coverage')}</span>
          <span className={`lx-metric__v${c.tone ? ` ${c.tone}` : ''}`}>{c.value}</span>
          {coverageProgress !== null && <div className="lx-progress" role="progressbar" aria-label={t('calibration.performance.m.coverage')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={coverageProgress}><i style={{ width: `${coverageProgress}%` }} /></div>}
          <span className="lx-metric__n">{coverage ? t('calibration.performance.m.coverageNote', { n: coverage.sample_size, total: coverage.denominator, method: coverage.method }) : waitingNote}</span>
        </div>
      </div>

      <div className="lx-cols">
        <section className="lx-card lx-main" aria-label={t('calibration.performance.streams')}>
          <div className="lx-card__head"><h2 className="lx-h2">{t('calibration.performance.streams')}</h2></div>
          <div className="lx-scroll">
            <table className="lx-table lx-table--min-520">
              <thead><tr><th>{t('calibration.performance.col.stream')}</th><th className="r">{t('calibration.performance.col.samples')}</th><th className="r">{t('calibration.audit.col.confirmedErrors')}</th><th className="r">{t('calibration.audit.col.rate')}</th><th>{t('calibration.performance.col.use')}</th></tr></thead>
              <tbody>
                {id === null && <tr><td colSpan={5} className="lx-muted">{t('calibration.performance.pickToViewStreams')}</td></tr>}
                {id !== null && (evaluation.isLoading || report.isLoading) && <tr><td colSpan={5}>{t('calibration.performance.loading')}</td></tr>}
                {streams.map((s) => {
                  const reviewed = num(s.q.frames_reviewed);
                  const errors = num(s.q.open_issues);
                  return (
                    <tr key={s.name}>
                      <td><div className="lx-cell__main">{s.name}</div><div className="lx-cell__sub">{t('calibration.performance.rankedReviewed', { reviewed, ranked: num(s.q.frames_ranked) })}</div></td>
                      <td className="r">{reviewed}</td>
                      <td className="r">{errors}</td>
                      <td className="r">{reviewed > 0 ? percent(errors / reviewed) : <span className="lx-subtle">—</span>}</td>
                      <td className="lx-muted">{s.use}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td><div className="lx-cell__main">{PERF_BENCHMARK_STREAM.name}</div><SampleDataBadge /></td>
                  <td className="r">{PERF_BENCHMARK_STREAM.n}</td><td className="r">{PERF_BENCHMARK_STREAM.errors}</td><td className="r">{PERF_BENCHMARK_STREAM.rate}</td>
                  <td className="lx-muted">{t(PERF_BENCHMARK_STREAM.useKey)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="lx-card__foot lx-stack lx-stack--2">
            <span>{t('calibration.performance.streamsFoot')}</span>
            {/* TODO(backend): luồng Benchmark cần API benchmark (GET /api/benchmarks/). */}
            <NotConnectedNotice detail={t('calibration.performance.benchmarkNoApi')} />
          </div>
        </section>
        <section className="lx-card lx-side" aria-label={t('calibration.performance.active')}>
          <div className="lx-card__head"><h2 className="lx-h2">{t('calibration.performance.active')}</h2><SampleDataBadge /><Link className="lx-link lx-text-13" href="/calibration/calibration">{t('calibration.performance.openCalibration')}</Link></div>
          {/* TODO(backend): GET /api/calibration/reviewers/, GET /api/calibration/models/ */}
          <div className="lx-card__body"><NotConnectedNotice /></div>
          <ul className="lx-list">
            {ACTIVE_CALIBRATIONS.map((item) => (
              <li key={item.name.key + (item.name.params?.person ?? '')}>
                {item.progress ? (
                  <>
                    <div className="lx-row lx-row--between"><span className="lx-cell__main">{t(item.name.key, item.name.params)}</span><span className="lx-num">{item.progress.label}</span></div>
                    <div className="lx-progress lx-mt-6"><i style={{ width: `${item.progress.pct}%` }} /></div>
                  </>
                ) : (
                  <><div className="lx-cell__main">{t(item.name.key, item.name.params)}</div><div className="lx-cell__sub">{item.sub && t(item.sub)}</div></>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

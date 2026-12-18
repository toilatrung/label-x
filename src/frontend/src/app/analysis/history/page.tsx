'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { FlowNav } from '@/components/layout/FlowNav';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { useAuth } from '@/lib/auth/auth-context';
import { canAccessAnalysis, hasDatasetPermission } from '@/lib/auth/roles';
import { errorMessage } from '@/lib/api/errors';
import { DatasetPicker } from '@/lib/execution/DatasetPicker';
import { snapshotCode } from '@/lib/format';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { ProgressBar } from '@/components/execution/ProgressBar';
import { AnalysisProgress } from '@/components/execution/AnalysisProgress';
import { CandidateEvidenceList } from '@/components/execution/CandidateEvidenceList';
import { getSnapshot } from '@/lib/snapshots/api';
import { cancelRun, cursorFrom, engineStatusLabel, getLedger, getRun, listCandidates, listRuns, listShards, retryRun, runStatusLabel, type LedgerEntry, type RetryEngine } from '@/lib/execution/api';

function exclusionText(row: LedgerEntry) {
  return Object.entries(row.not_checked_reasons).filter(([reason, count]) => count > 0 && ['not_applicable', 'not_triggered'].includes(reason)).map(([reason, count]) => `${reason}: ${count}`).join(' · ');
}

const ENGINE_NAME_KEYS: Record<string, MessageKey> = {
  schema: 'analysis.history.engine.schema',
  geometry: 'analysis.history.engine.geometry',
  duplicate: 'analysis.history.engine.duplicate',
  detector: 'analysis.history.engine.detector',
  vlm: 'analysis.history.engine.vlm',
  metric: 'analysis.history.engine.metric',
};

function statusBadge(status: string) {
  if (status === 'completed' || status === 'checked') return 'lx-badge--success';
  if (status === 'partial') return 'lx-badge--warning';
  if (status === 'failed') return 'lx-badge--danger';
  if (status === 'running' || status === 'queued') return 'lx-badge--info';
  return '';
}

function runDuration(t: ReturnType<typeof useI18n>['t'], createdAt: string, finishedAt?: string | null) {
  const end = finishedAt ? new Date(finishedAt).getTime() : Date.now();
  const minutes = Math.max(0, Math.round((end - new Date(createdAt).getTime()) / 60_000));
  if (minutes < 60) return t('analysis.history.minutes', { m: minutes });
  return t('analysis.history.hoursMinutes', { h: Math.floor(minutes / 60), m: minutes % 60 });
}

function HistoryContent() {
  const { t, formatDateTime } = useI18n();
  const engineName = (engine: string): string => (ENGINE_NAME_KEYS[engine] ? t(ENGINE_NAME_KEYS[engine]) : engine);
  const params = useSearchParams();
  const { session, datasetId } = useAuth();
  const client = useQueryClient();
  const queryRunId = Number(params.get('run'));
  const [chosenId, setChosenId] = useState<number | null>(null);
  const [ignoreQueryRun, setIgnoreQueryRun] = useState(false);
  const [runCursor, setRunCursor] = useState<string | null>(null);
  const [shardCursor, setShardCursor] = useState<string | null>(null);
  const [candidateCursor, setCandidateCursor] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const selectedId = chosenId ?? (!ignoreQueryRun && Number.isInteger(queryRunId) && queryRunId > 0 ? queryRunId : null);
  const canManage = hasDatasetPermission(session, datasetId, (role) => role === 'qa_lead' || role === 'super_admin');
  const runs = useQuery({ queryKey: ['analysis-runs', session?.user.id, datasetId, runCursor], queryFn: ({ signal }) => listRuns(datasetId!, runCursor, signal), enabled: datasetId !== null, retry: false, refetchInterval: (q) => q.state.data?.results.some((r) => ['queued', 'running'].includes(r.status)) ? 3000 : false });
  const detail = useQuery({ queryKey: ['analysis-run', session?.user.id, selectedId], queryFn: ({ signal }) => getRun(selectedId!, signal), enabled: selectedId !== null && datasetId !== null, retry: false, refetchInterval: (q) => q.state.data && ['queued', 'running'].includes(q.state.data.status) ? 3000 : false });
  const ledger = useQuery({ queryKey: ['analysis-ledger', session?.user.id, selectedId], queryFn: ({ signal }) => getLedger(selectedId!, signal), enabled: !!detail.data && selectedId !== null, retry: false, refetchInterval: (q) => (detail.data && ['queued', 'running'].includes(detail.data.status)) || (detail.data?.status !== 'cancelled' && q.state.data?.some(row => row.pending > 0)) ? 3000 : false });
  const shards = useQuery({ queryKey: ['analysis-shards', session?.user.id, selectedId, shardCursor], queryFn: ({ signal }) => listShards(selectedId!, shardCursor, signal), enabled: !!detail.data && selectedId !== null, retry: false, refetchInterval: detail.data && ['queued', 'running'].includes(detail.data.status) ? 3000 : false });
  const candidates = useQuery({ queryKey: ['analysis-candidates', session?.user.id, selectedId, candidateCursor], queryFn: ({ signal }) => listCandidates(selectedId!, candidateCursor, signal), enabled: !!detail.data && selectedId !== null, retry: false, refetchInterval: detail.data && ['queued', 'running'].includes(detail.data.status) ? 3000 : false });
  const selected = detail.data;
  const selectedStatus = selected?.status;
  useEffect(() => {
    if (!selectedId || !selectedStatus || ['queued', 'running'].includes(selectedStatus)) return;
    // The final detail response can arrive before the last ledger/candidate poll.
    for (const prefix of ['analysis-ledger', 'analysis-shards', 'analysis-candidates']) {
      void client.invalidateQueries({ queryKey: [prefix, session?.user.id, selectedId] }, { cancelRefetch: false });
    }
  }, [client, selectedId, session?.user.id, selectedStatus]);
  const reviewReady = selected?.score_version === 'score_v0' && ['completed', 'partial'].includes(selected.status);
  // B-4: đánh giá lại candidate cần revision Snapshot của run (backend: revision_sha256, rỗng thì snapshot_id).
  const canReEvaluate = hasDatasetPermission(session, datasetId, (role) => ['reviewer', 'qa_lead', 'qc_admin', 'super_admin'].includes(role));
  const runSnapshot = useQuery({ queryKey: ['analysis-run-snapshot', session?.user.id, selected?.snapshot_id], queryFn: ({ signal }) => getSnapshot(selected!.snapshot_id, signal), enabled: !!selected && canReEvaluate, retry: false });
  const reEvaluateRevision = canReEvaluate && runSnapshot.data ? (runSnapshot.data.revision_hash || String(runSnapshot.data.id)) : null;
  async function act(kind: 'cancel' | 'retry', engine?: RetryEngine) {
    if (!selectedId || !canManage || acting) return;
    setActing(true); setActionError(null);
    try {
      if (kind === 'cancel') await cancelRun(selectedId);
      else if (engine) await retryRun(selectedId, engine);
      else return;
      await Promise.all([
        client.invalidateQueries({ queryKey: ['analysis-runs', session?.user.id] }),
        client.invalidateQueries({ queryKey: ['analysis-run', session?.user.id, selectedId] }),
        client.invalidateQueries({ queryKey: ['analysis-ledger', session?.user.id, selectedId] }),
        client.invalidateQueries({ queryKey: ['analysis-shards', session?.user.id, selectedId] }),
        client.invalidateQueries({ queryKey: ['analysis-candidates', session?.user.id, selectedId] }),
      ]);
    } catch (err) { setActionError(errorMessage(err)); }
    finally { setActing(false); }
  }
  return <AppShell activeKey="analysis" flowStep={3} showFlowNav={false} pageHeader={<div className="lx-head"><div className="lx-head__text"><h1 className="lx-h1">{t('layout.flow.analysis.history')}</h1><p className="lx-lead">{t('analysis.history.lead')}</p></div></div>}>
    <div className="lx-cols">
      <section className="lx-card lx-main" aria-label={t('analysis.history.runs')}>
        <FlowNav flow="analysis" currentStep={3} variant="tabs" inCard />
        <header className="lx-card__head"><h2 className="lx-h2">{t('analysis.history.runs')}</h2><span className="lx-hint">{datasetId === null ? t('analysis.history.noDataset') : `Dataset #${datasetId}`}</span></header>
        <div className="lx-card__body"><DatasetPicker onChange={(nextDatasetId) => { setChosenId(null); if (datasetId !== null && nextDatasetId !== datasetId) setIgnoreQueryRun(true); setRunCursor(null); setShardCursor(null); setCandidateCursor(null); }} /></div>
        {!datasetId && <div className="lx-card__body lx-muted">{t('analysis.history.pickDataset')}</div>}
        {runs.isError && <div role="alert" className="lx-card__body">{errorMessage(runs.error)}</div>}
        {runs.isLoading && datasetId && <div className="lx-card__body">{t('analysis.history.loading')}</div>}
        {runs.data && <><div className="lx-scroll"><table className="lx-table lx-table--min-520"><thead><tr><th>{t('layout.ctx.run')}</th><th>Snapshot</th><th>{t('analysis.history.col.started')}</th><th className="r">{t('common.term.coverage')}</th><th>{t('analysis.history.col.status')}</th></tr></thead><tbody>
          {runs.data.results.map((r) => <tr key={r.id} aria-selected={selectedId === r.id}><td><div className="lx-cell__main lx-mono">#QC-{r.id}</div><button type="button" className="lx-btn lx-btn--sm" onClick={() => { setChosenId(r.id); setIgnoreQueryRun(true); setShardCursor(null); setCandidateCursor(null); }}>{t('analysis.history.details')}</button></td><td className="lx-mono">{snapshotCode(r.snapshot_id)}</td><td className="lx-muted">{formatDateTime(r.created_at)}</td><td className="r">—</td><td><span className={`lx-badge ${statusBadge(r.status)}`}>{t(runStatusLabel[r.status])}</span></td></tr>)}
          {runs.data.results.length === 0 && <tr><td colSpan={5}>{t('analysis.history.noRuns')}</td></tr>}
        </tbody></table></div></>}
        {runs.data?.next && <footer className="lx-card__foot"><button className="lx-btn lx-btn--sm" type="button" onClick={() => setRunCursor(cursorFrom(runs.data?.next))}>{t('analysis.history.nextPage')}</button></footer>}
      </section>
      <section className="lx-card lx-side lx-side--wide" aria-label={t('analysis.history.detailAria')}>
        <header className="lx-card__head"><h2 className="lx-h2">{t('analysis.history.details')} {selectedId ? <span className="lx-mono">#QC-{selectedId}</span> : null}</h2>{selected && <span className="lx-hint">{t('analysis.history.duration', { duration: runDuration(t, selected.created_at, selected.finished_at) })}</span>}</header>
        {!selectedId && <div className="lx-card__body lx-muted">{t('analysis.history.selectHint')}</div>}
        {detail.isLoading && <div className="lx-card__body">{t('analysis.history.detailLoading')}</div>}
        {detail.isError && <div className="lx-card__body" role="alert">{errorMessage(detail.error)}</div>}
        {selected && <div className="lx-card__body lx-stack lx-stack--3">
          <AnalysisProgress run={selected} ledger={ledger.data} updatedAt={Math.min(detail.dataUpdatedAt, ledger.dataUpdatedAt || detail.dataUpdatedAt)} error={detail.isError ? errorMessage(detail.error) : ledger.isError ? errorMessage(ledger.error) : null} />
          {(ledger.data ?? []).map((row) => <div key={row.engine} className="lx-stack lx-stack--2"><div className="lx-row lx-row--between"><span>{engineName(row.engine)}</span><span className={`lx-badge ${statusBadge(row.status)}`}>{t(engineStatusLabel[row.status])}</span></div>{<ProgressBar label={t('analysis.history.engineProgress', { engine: engineName(row.engine) })}
            value={row.total > 0 ? Math.round(100 * (row.completed + row.failed + row.not_checked) / row.total) : undefined}
            active={['queued', 'running'].includes(selected.status) && row.pending > 0}
            paused={detail.isError || ledger.isError || selected.engines.find(engine => engine.engine === row.engine)?.progress?.stale}
            warning={row.status === 'partial' || row.failed > 0} />}{selected.engines.find((engine) => engine.engine === row.engine)?.reason && <span className="lx-hint">{selected.engines.find((engine) => engine.engine === row.engine)?.reason}</span>}</div>)}
          {ledger.isLoading && <span className="lx-muted">{t('analysis.history.coverageLoading')}</span>}
          {ledger.isError && <span role="alert">{errorMessage(ledger.error)}</span>}
          {candidates.data && <div className="lx-callout lx-callout--info"><span className="lx-callout__text">{candidates.data.raw_count === null ? t('analysis.cand.dedupOnly', { dedup: candidates.data.dedup_count }) : t('analysis.cand.rawToDedup', { raw: candidates.data.raw_count, dedup: candidates.data.dedup_count })} {reviewReady ? t('analysis.history.queueReady') : ['queued', 'running'].includes(selected.status) ? t('analysis.history.queueSoon') : t('analysis.history.queueNone')}</span></div>}
          <div className="lx-actions">
            {canManage && !selected.is_final && ['partial', 'failed', 'completed', 'cancelled'].includes(selected.status) && selected.engines.filter(engine => engine.status === 'failed' || engine.status === 'partial' || (engine.failed_units ?? 0) > 0 || (engine.progress?.skipped ?? 0) > 0).map(engine => <button key={engine.engine} className="lx-btn" type="button" disabled={acting} onClick={() => act('retry', engine.engine as RetryEngine)}>{t('analysis.history.rerun', { engine: engine.engine === 'vlm' ? 'VLM' : engineName(engine.engine) })}</button>)}
            <Link className="lx-btn lx-btn--primary" href={`/review?run=${selected.id}`}>{t('analysis.history.openReview')}</Link>
          </div>
          {selected.engines.some(engine => (engine.failed_units ?? 0) > 0 || ['partial', 'failed'].includes(engine.status)) && <p className="lx-hint">{t('analysis.history.rerunHint')}</p>}
          {actionError && <p role="alert" className="lx-callout">{actionError}</p>}
        </div>}
      </section>
    </div>
    {selectedId && datasetId && <section className="lx-card" aria-label={t('analysis.history.techAria')}>
      <div className="lx-card__body lx-stack">
      <h2 className="lx-h2">{t('analysis.history.tech')} <span className="lx-mono">#QC-{selectedId}</span></h2>
      {detail.isError && <p role="alert">{errorMessage(detail.error)}</p>}
      {detail.isLoading && <p>{t('analysis.history.detailLoading')}</p>}
      {selected && <><div className="lx-execution-summary"><span>Snapshot {snapshotCode(selected.snapshot_id)}</span><span>{t('analysis.history.configVersion', { id: selected.config_version_id })}</span><span>Seed {selected.seed}</span><strong>{t(runStatusLabel[selected.status])}</strong></div>
        {selected.status === 'queued' && detail.dataUpdatedAt - new Date(selected.created_at).getTime() > 120_000 && <p role="alert" className="lx-callout">{t('analysis.history.stuck')}</p>}
        {canManage && ['queued', 'running'].includes(selected.status) && <div className="lx-execution-actions"><button className="lx-btn" type="button" disabled={acting} onClick={() => act('cancel')}>{t('analysis.history.cancelRun')}</button></div>}
        {actionError && <p role="alert" className="lx-callout">{actionError}</p>}
        <h3>{t('analysis.history.ledger')}</h3>
        {ledger.isError && <p role="alert">{errorMessage(ledger.error)}</p>}
        {ledger.data && <div className="lx-execution-scroll"><table className="lx-table"><thead><tr><th>Engine</th><th>{t('analysis.history.col.status')}</th><th>{t('common.term.coverage')}</th><th>{t('analysis.history.col.completed')}</th><th>{t('analysis.history.col.failed')}</th><th>{t('analysis.history.col.pending')}</th><th>{t('analysis.history.col.notChecked')}</th></tr></thead><tbody>{ledger.data.map((row) => <React.Fragment key={row.engine}><tr><td>{engineName(row.engine)}{row.required ? ` · ${t('analysis.history.required')}` : ''}</td><td><span className={`lx-badge lx-engine-status--${row.status}`}>{t(engineStatusLabel[row.status])}</span></td><td>{row.coverage === null ? 'N/A' : `${Math.round(row.coverage * 100)}%`} ({row.completed}/{row.eligible})</td><td>{row.completed}</td><td>{row.failed}</td><td>{row.pending}</td><td>{row.not_checked}</td></tr>
          {row.excluded > 0 && <tr><td colSpan={7}><div className="lx-execution-warning" role="note">⚠ {t('analysis.history.excluded', { n: row.excluded, unit: row.unit, reasons: exclusionText(row), version: row.applicability_version })}</div></td></tr>}
          {row.not_checked > row.excluded && <tr><td colSpan={7}>{t('analysis.history.notCheckedPrefix')} {Object.entries(row.not_checked_reasons).filter(([reason, count]) => count > 0 && !['not_applicable', 'not_triggered'].includes(reason)).map(([reason, count]) => `${reason}: ${count}`).join(' · ')}</td></tr>}
        </React.Fragment>)}</tbody></table></div>}
        <h3>{t('analysis.history.shards')}</h3>
        {shards.isError && <p role="alert">{errorMessage(shards.error)}</p>}
        {shards.data && <div className="lx-execution-scroll"><table className="lx-table"><thead><tr><th>Shard</th><th>Engine</th><th>{t('analysis.history.col.status')}</th><th>{t('analysis.history.col.attempt')}</th><th>{t('analysis.history.col.lastError')}</th></tr></thead><tbody>{shards.data.results.map((s) => <tr key={s.id}><td>{s.shard_key}</td><td>{engineName(s.engine)}</td><td>{s.status}</td><td>{s.attempt}</td><td>{s.last_error || '—'}</td></tr>)}{shards.data.results.length === 0 && <tr><td colSpan={5}>{t('analysis.history.noShards')}</td></tr>}</tbody></table></div>}
        {shards.data?.next && <button type="button" className="lx-btn lx-btn--sm" onClick={() => setShardCursor(cursorFrom(shards.data?.next))}>{t('analysis.history.nextShards')}</button>}
        <h3>{t('analysis.history.candidates')}</h3>
        <div className="lx-execution-candidates">
          <CandidateEvidenceList
            candidates={candidates.data?.results}
            rawCount={candidates.data?.raw_count}
            dedupCount={candidates.data?.dedup_count}
            isLoading={candidates.isPending}
            error={candidates.isError ? errorMessage(candidates.error) : null}
            reEvaluateRevision={reEvaluateRevision}
          />
          {candidates.data?.next && (
            <button
              type="button"
              className="lx-btn lx-btn--sm"
              onClick={() => setCandidateCursor(cursorFrom(candidates.data?.next))}
            >
              {t('analysis.history.nextCandidates')}
            </button>
          )}
        </div>
      </>}
      </div>
    </section>}
  </AppShell>;
}

function HistoryFallback() {
  return <div>{useI18n().t('analysis.history.loadingHistory')}</div>;
}

export default function ExecutionHistoryPage() {
  const { t } = useI18n();
  return <AuthGuard permissionCheck={canAccessAnalysis} requiredPermissionName={t('analysis.config.permissionName')}><Suspense fallback={<HistoryFallback />}><HistoryContent /></Suspense></AuthGuard>;
}

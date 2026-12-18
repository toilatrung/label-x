'use client';

import React, { useEffect, useState } from 'react';
import { ProgressBar } from './ProgressBar';
import type { LedgerEntry, Run } from '@/lib/execution/api';
import { useI18n, type MessageKey } from '@/lib/i18n';

const NAME_KEYS: Record<string, MessageKey> = {
  schema: 'analysis.progress.engine.schema', geometry: 'analysis.progress.engine.geometry', duplicate: 'analysis.progress.engine.duplicate',
  detector: 'analysis.progress.engine.detector', metric: 'analysis.progress.engine.metric', vlm: 'analysis.progress.engine.vlm',
};
const PHASE_KEYS: Record<string, MessageKey> = {
  queued: 'analysis.progress.phase.queued', preparing: 'analysis.progress.phase.preparing', running: 'analysis.progress.phase.running',
  waiting_retry: 'analysis.progress.phase.waiting_retry', overdue: 'analysis.progress.phase.overdue', finished: 'analysis.progress.phase.finished',
};
const TERMINAL = new Set(['completed', 'partial', 'failed', 'cancelled']);
const ENGINE_DONE = new Set(['completed', 'checked', 'partial', 'failed', 'not_checked', 'cancelled']);

export function AnalysisProgress({ run, ledger, error, updatedAt }: {
  run: Run; ledger?: LedgerEntry[]; error?: string | null; updatedAt?: number;
}) {
  const { t, formatTime } = useI18n();
  const engineName = (engine: string) => (NAME_KEYS[engine] ? t(NAME_KEYS[engine]) : engine);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!updatedAt || TERMINAL.has(run.status)) return;
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, [updatedAt, run.status]);
  const updateStale = !!updatedAt && !TERMINAL.has(run.status) && now - updatedAt > 30_000;
  const hasPending = (engine: string) => run.status !== 'cancelled' && (ledger?.find(row => row.engine === engine)?.pending ?? 0) > 0;
  const ended = TERMINAL.has(run.status) && !run.engines.some(engine => hasPending(engine.engine));
  const failed = run.engines.filter(engine => engine.status === 'failed' || engine.status === 'partial' || (engine.failed_units ?? 0) > 0);
  const resolved = run.engines.filter(engine => ENGINE_DONE.has(engine.status) && !hasPending(engine.engine));
  const active = run.engines.filter(engine => !ENGINE_DONE.has(engine.status) || hasPending(engine.engine));
  const progress = run.engines.map(engine => {
    if (ENGINE_DONE.has(engine.status) && !hasPending(engine.engine)) return 1;
    const row = ledger?.find(item => item.engine === engine.engine);
    if (!row || row.total <= 0) return 0;
    return Math.min(1, (row.completed + row.failed + row.not_checked) / row.total);
  });
  const percent = ended ? 100 : Math.min(99, Math.floor(100 * progress.reduce((sum, value) => sum + value, 0) / Math.max(1, progress.length)));
  const stale = updateStale || run.engines.some(engine => engine.progress?.stale);
  const waiting = active.filter(engine => engine.progress?.phase === 'waiting_retry');
  const vlm = active.find(engine => engine.engine === 'vlm');
  const vlmRow = ledger?.find(row => row.engine === 'vlm');
  const preparation = !!vlm && (!vlmRow || vlmRow.total === 0) && active.every(engine => engine.engine === 'vlm');
  const title = ended && run.status === 'cancelled' ? t('analysis.progress.title.cancelled')
    : ended && run.status === 'failed' ? t('analysis.progress.title.failed')
      : ended && run.status === 'partial' ? t('analysis.progress.title.partial')
        : ended && run.status === 'completed' ? t('analysis.progress.title.completed')
          : stale ? t('analysis.progress.title.stale')
            : waiting.length && !active.some(engine => engine.progress?.phase === 'running') ? t('analysis.progress.title.waitingRetry')
          : run.status === 'queued' ? t('analysis.progress.title.queued')
            : preparation ? t('analysis.progress.title.vlmPrep')
              : active.length ? t('analysis.progress.title.processing', { engines: active.map(engine => engineName(engine.engine)).join(', ') })
                : t('analysis.progress.title.finalizing');

  return <section className="lx-stack lx-stack--2" aria-label={t('analysis.progress.aria')}>
    <div className="lx-row lx-row--between" aria-live="polite"><strong>{title}</strong><span>{t('analysis.progress.resolved', { done: resolved.length, total: run.engines.length })}</span></div>
    <ProgressBar label={t('analysis.progress.total')} value={ledger || ended ? percent : undefined}
      active={!TERMINAL.has(run.status)} paused={!!error || stale} warning={failed.length > 0 || run.status === 'partial' || run.status === 'failed'} />
    <p className="lx-hint">{ledger || ended ? t('analysis.progress.percent', { pct: percent }) : t('analysis.progress.unknown')} · {t('analysis.progress.note')}</p>
    {updatedAt && <p className="lx-hint">{t('analysis.progress.confirmedAt', { time: formatTime(updatedAt, true) })}{updateStale ? ` · ${t('analysis.progress.noUpdate')}` : ''}</p>}
    {vlmRow && vlmRow.total > 0 && <p className="lx-hint">{t('analysis.progress.vlmCounts', { done: vlmRow.completed, failed: vlmRow.failed, pending: vlmRow.pending })}</p>}
    {run.engines.filter(engine => engine.progress).map(engine => {
      const p = engine.progress!;
      const phaseLabel = PHASE_KEYS[p.phase] ? t(PHASE_KEYS[p.phase]) : p.phase;
      return <p key={engine.engine} className="lx-hint">{engineName(engine.engine)}: {phaseLabel}
        {p.retry_at && p.phase === 'waiting_retry' && ` · ${t('analysis.progress.retryAt', { time: formatTime(p.retry_at, true) })}`}
        {p.last_activity_at && ` · ${t('analysis.progress.lastActivity', { time: formatTime(p.last_activity_at, true) })}`}
        {engine.engine === 'vlm' && ` · ${t('analysis.progress.vlmCalls', { calls: p.provider_calls, failed: p.failed, skipped: p.skipped })}`}
      </p>;
    })}
    {failed.length > 0 && <p role="alert" className="lx-callout lx-callout--warning">{t('analysis.progress.failedEngines', { engines: failed.map(engine => engineName(engine.engine)).join(', ') })}{!ended && ` ${t('analysis.progress.restContinues')}`}</p>}
    {run.engines.some(engine => engine.status === 'not_checked') && <p className="lx-hint">{t('analysis.progress.notCheckedNote')}</p>}
    {error && <p role="alert">{t('analysis.progress.loadFailed', { error })}</p>}
  </section>;
}

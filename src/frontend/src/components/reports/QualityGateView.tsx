'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/auth-context';
import { hasDatasetPermission } from '@/lib/auth/roles';
import { errorMessage } from '@/lib/api/errors';
import { useI18n, useT, type MessageKey } from '@/lib/i18n';
import { ReportRunPicker, useSelectedRunId } from '@/components/reports/ReportRunPicker';
import { useRunGate, useRunReport } from '@/lib/reports/queries';
import {
  approveRelease, createWaiver, decideWaiver, GATE_CONDITION_LABEL_KEYS, newIdempotencyKey, percent, sourceReasonLabel,
  WAIVABLE_CONDITIONS, type GateCondition, type GateConditionName, type GateResult, type Release, type Waiver,
} from '@/lib/reports/api';

const STATUS_BADGE: Record<GateCondition['status'], { tone: string; label: MessageKey }> = {
  passed: { tone: 'success', label: 'reports.gate.status.passed' },
  failed: { tone: 'danger', label: 'reports.gate.status.failed' },
  not_checked: { tone: '', label: 'reports.gate.status.not_checked' },
  waived: { tone: 'info', label: 'reports.gate.status.waived' },
};

const GATE_BADGE: Record<GateResult['status'], { tone: string; label: MessageKey }> = {
  passed: { tone: 'success', label: 'reports.gate.overall.passed' },
  failed: { tone: 'danger', label: 'reports.gate.overall.failed' },
  not_checked: { tone: '', label: 'reports.gate.overall.not_checked' },
};

const ACTION_KEYS: Record<GateConditionName, MessageKey | null> = {
  coverage: 'reports.gate.action.coverage',
  open_critical_issues: 'reports.gate.action.open_critical_issues',
  rework_verified: null,
  residual: 'reports.gate.action.residual',
  agreement: 'reports.gate.action.agreement',
};

function badgeClass(tone: string) {
  return `lx-badge${tone ? ` lx-badge--${tone}` : ''}`;
}

function ResultCell({ c }: { c: GateCondition }) {
  const { t, locale } = useI18n();
  if (c.observed === null || c.observed === undefined) return <span className="lx-subtle">{t('reports.gate.result.noData')}</span>;
  const strong = c.status === 'failed' ? 'is-bad lx-strong' : 'lx-strong';
  if (c.name === 'open_critical_issues') {
    return <><span className={strong}>{c.observed}</span>{t('reports.gate.result.openSuffix', { threshold: c.threshold })}</>;
  }
  const limitKey = c.name === 'residual' ? 'reports.gate.result.limitMax' : 'reports.gate.result.limit';
  return <><span className={strong}>{percent(c.observed, 1, locale)}</span>{t(limitKey, { value: percent(c.threshold, 0, locale) })}</>;
}

function ActionCell({ c }: { c: GateCondition }) {
  const t = useT();
  if (c.status === 'waived') return <span className="lx-muted">{t('reports.gate.action.waiverBefore')}<span className="lx-mono">#{c.waiver_id}</span>{t('reports.gate.action.waiverAfter')}</span>;
  if (c.status === 'passed') return <span className="lx-subtle">—</span>;
  if (c.name === 'rework_verified') return <Link className="lx-link" href="/review/rework">{t('reports.gate.action.openRework')}</Link>;
  if (c.status === 'not_checked') return <>{t(WAIVABLE_CONDITIONS.includes(c.name) ? 'reports.gate.action.supplementOrWaiver' : 'reports.gate.action.supplement')}</>;
  const key = ACTION_KEYS[c.name];
  return <>{key ? t(key) : ''}</>;
}

export function QualityGateHeader() {
  const t = useT();
  const runId = useSelectedRunId();
  const gate = useRunGate(runId);
  const badge = gate.data ? GATE_BADGE[gate.data.status] : null;
  return (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('layout.flow.reports.gate')}</h1>
        <p className="lx-lead">
          {t('reports.gate.lead')}{runId ? <>{t('reports.gate.leadRun')}<span className="lx-mono">#QC-{runId}</span></> : null}.
          {' '}{t('reports.gate.leadRule')}
        </p>
      </div>
      <div className="lx-actions">{badge && <span className={badgeClass(badge.tone)}>{t(badge.label)}</span>}</div>
    </div>
  );
}

function defaultExpiry(): string {
  return new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

function WaiverRequestForm({ runId, gate, canRequest }: { runId: number; gate: GateResult; canRequest: boolean }) {
  const t = useT();
  const { session } = useAuth();
  const client = useQueryClient();
  const open = gate.conditions.filter((c) => WAIVABLE_CONDITIONS.includes(c.name) && c.status !== 'passed' && c.status !== 'waived');
  const [condition, setCondition] = useState<GateConditionName | ''>('');
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  const [expires, setExpires] = useState(defaultExpiry);
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Waiver | null>(null);
  const chosen = condition && open.some((c) => c.name === condition) ? condition : open[0]?.name ?? '';
  const ready = canRequest && !!chosen && reason.trim() !== '' && evidence.trim() !== '' && expires !== '' && !busy;

  async function submit() {
    if (!ready || !chosen) return;
    setBusy(true); setError(null); setCreated(null);
    try {
      const waiver = await createWaiver({
        run_id: runId, condition: chosen, reason: reason.trim(), evidence: evidence.trim(),
        expires_at: new Date(`${expires}T23:59:59`).toISOString(),
      }, key);
      setCreated(waiver); setReason(''); setEvidence(''); setKey(newIdempotencyKey());
      await client.invalidateQueries({ queryKey: ['report-gate', session?.user.id, runId] });
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <div className="lx-stack lx-stack--2 lx-stack--divided">
      <span className="lx-label">{t('reports.waiver.title')}</span>
      {open.length === 0 && <p className="lx-muted lx-m-0 lx-text-13">{t('reports.waiver.none')}</p>}
      <div className="lx-field">
        <label className="lx-label" htmlFor="waiver-condition">{t('reports.waiver.condition')}</label>
        <select id="waiver-condition" className="lx-select" value={chosen} disabled={open.length === 0} onChange={(e) => setCondition(e.target.value as GateConditionName)}>
          {open.map((c) => <option key={c.name} value={c.name}>{t(GATE_CONDITION_LABEL_KEYS[c.name])}</option>)}
        </select>
      </div>
      <div className="lx-field">
        <label className="lx-label" htmlFor="waiver-reason">{t('reports.waiver.reason')}</label>
        <textarea id="waiver-reason" className="lx-textarea" value={reason} onChange={(e) => setReason(e.target.value)}
          placeholder={t('reports.waiver.reasonPlaceholder')} />
      </div>
      <div className="lx-field">
        <label className="lx-label" htmlFor="waiver-evidence">{t('reports.waiver.evidence')}</label>
        <textarea id="waiver-evidence" className="lx-textarea" value={evidence} onChange={(e) => setEvidence(e.target.value)}
          placeholder={t('reports.waiver.evidencePlaceholder')} />
      </div>
      <div className="lx-field">
        <label className="lx-label" htmlFor="waiver-expires">{t('reports.waiver.expires')}</label>
        <input id="waiver-expires" type="date" className="lx-input" value={expires} onChange={(e) => setExpires(e.target.value)} />
      </div>
      <button type="button" className="lx-btn" disabled={!ready} onClick={() => void submit()}>{busy ? t('reports.sending') : t('reports.waiver.submit')}</button>
      {!canRequest && <span className="lx-hint">{t('reports.waiver.onlyRequesters')}</span>}
      {error && <p role="alert" className="lx-callout lx-callout--compact lx-m-0">{error}</p>}
      {created && (
        <p className="lx-callout lx-callout--info lx-callout--compact lx-m-0" aria-live="polite">
          {t('reports.waiver.createdBefore')}<span className="lx-mono">#{created.id}</span>{t('reports.waiver.createdAfter', { condition: t(GATE_CONDITION_LABEL_KEYS[created.condition]) })}
        </p>
      )}
    </div>
  );
}

function WaiverDecisionForm({ runId }: { runId: number }) {
  const t = useT();
  const { session } = useAuth();
  const client = useQueryClient();
  const [waiverId, setWaiverId] = useState('');
  const [reason, setReason] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [decided, setDecided] = useState<Waiver | null>(null);
  const id = Number(waiverId);
  const ready = Number.isInteger(id) && id > 0 && reason.trim() !== '' && !busy;

  async function decide(approved: boolean) {
    if (!ready) return;
    setBusy(true); setError(null); setDecided(null);
    try {
      const waiver = await decideWaiver(id, { approved, reason: reason.trim() }, key);
      setDecided(waiver); setReason(''); setKey(newIdempotencyKey());
      await client.invalidateQueries({ queryKey: ['report-gate', session?.user.id, runId] });
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <div className="lx-stack lx-stack--2 lx-stack--divided">
      <span className="lx-label">{t('reports.decision.title')}</span>
      {/* Contract chưa có GET danh sách waiver chờ duyệt, nên người duyệt nhập mã waiver do người đề nghị gửi. */}
      <div className="lx-field">
        <label className="lx-label" htmlFor="waiver-id">{t('reports.decision.id')}</label>
        <input id="waiver-id" className="lx-input" inputMode="numeric" value={waiverId} onChange={(e) => setWaiverId(e.target.value.replace(/\D/g, ''))} />
      </div>
      <div className="lx-field">
        <label className="lx-label" htmlFor="waiver-decision-reason">{t('reports.decision.reason')}</label>
        <textarea id="waiver-decision-reason" className="lx-textarea" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="lx-row">
        <button type="button" className="lx-btn" disabled={!ready} onClick={() => void decide(true)}>{t('reports.decision.approve')}</button>
        <button type="button" className="lx-btn" disabled={!ready} onClick={() => void decide(false)}>{t('reports.decision.reject')}</button>
      </div>
      <span className="lx-hint">{session?.roles.some(r => r.role === 'super_admin' && r.dataset_id === null)
        ? t('reports.decision.superAdminHint')
        : t('reports.decision.otherPersonHint')}</span>
      {error && <p role="alert" className="lx-callout lx-callout--compact lx-m-0">{error}</p>}
      {decided && (
        <p className="lx-callout lx-callout--info lx-callout--compact lx-m-0" aria-live="polite">
          {t('reports.decision.recordedBefore')}<span className="lx-mono">#{decided.id}</span>{t('reports.decision.recordedAfter', { decision: decided.status === 'approved' ? t('reports.decision.approved') : decided.status === 'rejected' ? t('reports.decision.rejected') : decided.status })}
        </p>
      )}
    </div>
  );
}

function ReleaseApproveForm({ runId, gate }: { runId: number; gate: GateResult | undefined }) {
  const t = useT();
  const { session } = useAuth();
  const client = useQueryClient();
  const report = useRunReport(runId);
  const releaseId = report.data?.release_id ?? null;
  const canApprove = session?.roles.some((r) => r.role === 'product_owner' || r.role === 'super_admin') ?? false;
  const [note, setNote] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState<Release | null>(null);
  const ready = releaseId !== null && canApprove && !busy;

  async function approve() {
    if (!ready || releaseId === null) return;
    setBusy(true); setError(null); setApproved(null);
    try {
      const release = await approveRelease(releaseId, note.trim(), key);
      setApproved(release); setNote(''); setKey(newIdempotencyKey());
      await Promise.all([
        client.invalidateQueries({ queryKey: ['run-report', session?.user.id, runId] }),
        client.invalidateQueries({ queryKey: ['releases', session?.user.id] }),
        client.invalidateQueries({ queryKey: ['report-gate', session?.user.id, runId] }),
      ]);
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  return (
    <>
      {report.isLoading && <span className="lx-hint">{t('reports.approve.loading')}</span>}
      {report.isError && (
        <span className="lx-hint" role="alert">
          {errorMessage(report.error)} <button type="button" className="lx-btn lx-btn--sm" onClick={() => void report.refetch()}>{t('reports.retry')}</button>
        </span>
      )}
      {releaseId !== null && (
        <div className="lx-field">
          <label className="lx-label" htmlFor="release-note">{t('reports.approve.note')}<span className="lx-mono">#{releaseId}</span></label>
          <textarea id="release-note" className="lx-textarea" value={note} disabled={!canApprove} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
      <button type="button" className="lx-btn lx-btn--primary lx-btn--block" disabled={!ready} onClick={() => void approve()}>
        {busy ? t('reports.sending') : t('reports.approve.submit')}
      </button>
      {report.data && releaseId === null && (
        <span className="lx-hint">{t('reports.approve.noRelease')}</span>
      )}
      {releaseId !== null && !canApprove && <span className="lx-hint">{t('reports.approve.onlyApprovers')}</span>}
      {releaseId !== null && gate && gate.status !== 'passed' && (
        <span className="lx-hint">{t('reports.approve.gateRejects')}</span>
      )}
      {error && <p role="alert" className="lx-callout lx-callout--compact lx-m-0">{error}</p>}
      {approved && (
        <p className="lx-callout lx-callout--info lx-callout--compact lx-m-0" aria-live="polite">
          {t('reports.approve.recordedBefore')}<span className="lx-mono">#{approved.id}</span>{t('reports.approve.recordedAfter', { tag: approved.version_tag })}
        </p>
      )}
    </>
  );
}

export function QualityGateBody() {
  const t = useT();
  const { session, datasetId } = useAuth();
  const runId = useSelectedRunId();
  const gate = useRunGate(runId);
  const data = gate.data;
  const count = (s: GateCondition['status']) => data?.conditions.filter((c) => c.status === s).length ?? 0;
  const summary = data
    ? [t('reports.gate.summary.passed', { n: count('passed') }), t('reports.gate.summary.failed', { n: count('failed') }),
      count('not_checked') ? t('reports.gate.summary.notChecked', { n: count('not_checked') }) : '',
      count('waived') ? t('reports.gate.summary.waived', { n: count('waived') }) : ''].filter(Boolean).join(' · ')
    : '';
  const blocking = count('failed') + count('not_checked');
  const canRequest = hasDatasetPermission(session, datasetId, (role) => role === 'reviewer' || role === 'qa_lead');
  const canDecide = hasDatasetPermission(session, datasetId, (role) => role === 'qa_lead');
  const viaOrigin = data && (data.source_run_id !== data.run_id || data.source_reason !== 'selected_final');

  return (
    <div className="lx-cols">
      <section className="lx-card lx-main" aria-label={t('reports.gate.conditions')}>
        <div className="lx-card__head"><h2 className="lx-h2">{t('reports.gate.conditions')}</h2>{summary && <span className="lx-hint">{summary}</span>}</div>
        <div className="lx-card__body"><ReportRunPicker /></div>
        {runId === null && <div className="lx-card__body lx-muted">{t('reports.gate.chooseRun')}</div>}
        {gate.isLoading && <div className="lx-card__body">{t('reports.gate.loadingResult')}</div>}
        {gate.isError && (
          <div className="lx-card__body lx-row" role="alert">
            <span>{errorMessage(gate.error)}</span>
            <button type="button" className="lx-btn lx-btn--sm" onClick={() => void gate.refetch()}>{t('reports.retry')}</button>
          </div>
        )}
        {data && (
          <>
            {viaOrigin && (
              <div className="lx-card__body">
                <p className="lx-callout lx-callout--warning lx-callout--compact lx-m-0">
                  {t('reports.gate.viaBefore')}<span className="lx-mono">#QC-{data.source_run_id}</span>{t('reports.gate.viaAfter', { reason: sourceReasonLabel(data.source_reason, t) })}
                </p>
              </div>
            )}
            <div className="lx-scroll">
              <table className="lx-table lx-table--min-720">
                <thead><tr><th>{t('reports.gate.col.condition')}</th><th>{t('reports.gate.col.result')}</th><th>{t('reports.gate.col.status')}</th><th>{t('reports.gate.col.action')}</th></tr></thead>
                <tbody>
                  {data.conditions.map((c) => {
                    const b = STATUS_BADGE[c.status];
                    return (
                      <tr key={c.name}>
                        <td className="lx-cell__main">{GATE_CONDITION_LABEL_KEYS[c.name] ? t(GATE_CONDITION_LABEL_KEYS[c.name]) : c.name}</td>
                        <td className="lx-muted"><ResultCell c={c} />{c.reason ? <div className="lx-cell__sub">{sourceReasonLabel(c.reason, t)}</div> : null}</td>
                        <td><span className={badgeClass(b.tone)}>{t(b.label)}</span></td>
                        <td><ActionCell c={c} /></td>
                      </tr>
                    );
                  })}
                  {data.conditions.length === 0 && <tr><td colSpan={4}>{t('reports.gate.noConditions')}</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <aside className="lx-card lx-side" aria-label={t('reports.approve.title')}>
        <div className="lx-card__head"><h2 className="lx-h2">{t('reports.approve.title')}</h2></div>
        <div className="lx-card__body lx-stack">
          <p className="lx-muted lx-m-0 lx-text-13">
            {data && data.status === 'passed' && t('reports.gate.sideAllPassed')}
            {data && data.status !== 'passed' && t('reports.gate.sideBlocked', { n: blocking })}
            {!data && t('reports.gate.sideNoAuto')}
          </p>
          {runId !== null
            ? <ReleaseApproveForm key={`approve-${runId}`} runId={runId} gate={data} />
            : <button type="button" className="lx-btn lx-btn--primary lx-btn--block" disabled>{t('reports.approve.submit')}</button>}
          {runId !== null && data && <WaiverRequestForm key={runId} runId={runId} gate={data} canRequest={canRequest} />}
          {runId !== null && data && canDecide && <WaiverDecisionForm key={`decide-${runId}`} runId={runId} />}
        </div>
      </aside>
    </div>
  );
}

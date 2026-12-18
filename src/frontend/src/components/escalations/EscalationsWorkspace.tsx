'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { ApiRequestError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { useAuth } from '@/lib/auth/auth-context';
import { rolesForDataset } from '@/lib/auth/roles';
import { useI18n, useT, type MessageKey, type TFunction } from '@/lib/i18n';
import {
  adjudicateIssue,
  cursorFrom,
  getEscalations,
  makeIdempotencyKey,
  type Adjudication,
  type AdjudicationInput,
  type EscalationIssue,
  type GuidelineGap,
} from '@/lib/escalations/api';
import { DecisionCaseLookup } from './DecisionCaseLookup';
import { AdjudicationEmptyDetail } from './AdjudicationEmptyDetail';
import { GuidelineGapModal } from './GuidelineGapModal';

type Outcome = AdjudicationInput['outcome'];
type AfterAdjudication = AdjudicationInput['after_adjudication'];

const OUTCOMES: { value: Outcome; labelKey: MessageKey; noteKey: MessageKey }[] = [
  { value: 'confirm', labelKey: 'escalations.outcome.confirm', noteKey: 'escalations.outcome.confirm.note' },
  { value: 'reject', labelKey: 'escalations.outcome.reject', noteKey: 'escalations.outcome.reject.note' },
  { value: 'guideline_gap', labelKey: 'escalations.outcome.guidelineGap', noteKey: 'escalations.outcome.guidelineGap.note' },
];

const FAMILY_LABELS: Record<string, MessageKey> = {
  E1: 'escalations.family.E1', E2: 'escalations.family.E2', E3: 'escalations.family.E3', structural: 'escalations.family.structural',
};
const DECISION_LABELS: Record<string, MessageKey> = {
  confirm: 'escalations.reviewDecision.confirm', reject: 'escalations.reviewDecision.reject', uncertain: 'escalations.reviewDecision.uncertain',
  escalate: 'escalations.reviewDecision.escalate', request_fix: 'escalations.reviewDecision.request_fix',
  adjudicate_confirm: 'escalations.reviewDecision.adjudicate_confirm', adjudicate_reject: 'escalations.reviewDecision.adjudicate_reject',
  adjudicate_guideline_gap: 'escalations.reviewDecision.adjudicate_guideline_gap',
};
const issueCode = (id: number) => `QC-${String(id).padStart(5, '0')}`;
// Nhãn theo ngôn ngữ cho họ lỗi, mức độ, nguồn và trạng thái issue; giá trị lạ giữ nguyên để không che dữ liệu thật.
const SEVERITY_LABELS: Record<string, MessageKey> = {
  critical: 'escalations.severity.critical', high: 'escalations.severity.high', medium: 'escalations.severity.medium',
  minor: 'escalations.severity.minor', low: 'escalations.severity.low',
};
const ORIGIN_LABELS: Record<string, MessageKey> = { engine: 'escalations.origin.engine', reviewer: 'escalations.origin.reviewer' };
const STATE_LABELS: Record<string, MessageKey> = {
  escalated: 'escalations.state.escalated', confirmed: 'escalations.state.confirmed', rejected: 'escalations.state.rejected', open: 'escalations.state.open',
};
function labelOf(t: TFunction, labels: Record<string, MessageKey>, value: string): string {
  return Object.hasOwn(labels, value) ? t(labels[value]) : value;
}

function formatValue(value: string | number | null | undefined): string {
  return value === null || value === undefined || value === '' ? '—' : String(value);
}

/** Hàng 3 cột của thiết kế: Quyết định của reviewer, Bằng chứng, Hướng dẫn liên quan (dữ liệu thật từ issue). */
function EscalationSummary({ issue }: { issue: EscalationIssue }) {
  const t = useT();
  const ruleIds = [...new Set([...(issue.rule_ids ?? []), ...issue.evidence.flatMap((item) => (item.rule_id ? [item.rule_id] : []))])];
  return (
    <div className="lx-grid lx-grid--3">
      <div className="lx-stack lx-stack--tight"><span className="lx-label">{t('escalations.summary.decisions')}</span>
        {issue.review_decisions.length === 0 ? <div className="lx-muted lx-text-13">{t('escalations.summary.noDecisions')}</div> : (
          <table className="lx-table lx-table--sm"><tbody>
            {issue.review_decisions.map((decision) => (
              <tr key={decision.id}><td>{t('escalations.common.userN', { id: decision.actor_user_id })}</td><td><span className="lx-badge">{labelOf(t, DECISION_LABELS, decision.decision)}</span></td></tr>
            ))}
          </tbody></table>
        )}
      </div>
      <div className="lx-stack lx-stack--tight"><span className="lx-label">{t('escalations.summary.evidence')}</span>
        {issue.evidence.length === 0 ? <div className="lx-muted lx-text-13">{t('escalations.evidence.none')}</div> : (
          <div className="lx-muted lx-text-13">
            {issue.evidence.map((item, index) => (
              <div key={`${item.engine}:${item.rule_id ?? index}`}>
                {item.engine}: {formatValue(item.prediction_class ?? item.actual)}{item.confidence != null ? ` · ${item.confidence}` : ''}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="lx-stack lx-stack--tight"><span className="lx-label">{t('escalations.summary.guideline')}</span>
        <div className="lx-muted lx-text-13">
          {ruleIds.length === 0 ? t('escalations.summary.noRules') : <>{t('escalations.summary.rules')} <span className="lx-mono">{ruleIds.join(', ')}</span></>}
          <br /><Link className="lx-link" href="/configuration/guidelines">{t('escalations.summary.lookupGuidelines')}</Link>
        </div>
      </div>
    </div>
  );
}

function EscalationDetail({ issue }: { issue: EscalationIssue }) {
  const { t, tn, formatDateTime } = useI18n();
  return (
    <div className="lx-stack">
      <section className="lx-card" aria-label={t('escalations.evidence.aria', { id: issue.id })}>
        <header className="lx-card__head">
          <h2 className="lx-h2">{t('escalations.summary.evidence')}</h2>
          <span className="lx-hint">
            {t('escalations.evidence.anchor')} <span className="lx-mono">{issue.anchor.kind}</span> · {t('escalations.evidence.anchorPolicy')}{' '}
            <span className="lx-mono">{issue.anchor.policy_version}</span>
          </span>
        </header>
        {issue.evidence.length === 0 ? (
          <div className="lx-card__body lx-muted">{t('escalations.evidence.none')}</div>
        ) : (
          <div className="lx-scroll">
            <table className="lx-table" aria-label={t('escalations.evidence.tableAria')}>
              <thead>
                <tr>
                  <th>{t('escalations.evidence.col.engineRule')}</th>
                  <th>{t('escalations.evidence.col.expectedActual')}</th>
                  <th>{t('escalations.evidence.col.prediction')}</th>
                  <th>{t('escalations.evidence.col.confidenceIou')}</th>
                </tr>
              </thead>
              <tbody>
                {issue.evidence.map((item, index) => (
                  <tr key={`${item.engine}:${item.rule_id ?? index}`}>
                    <td>
                      <strong>{item.engine}</strong>
                      <div className="lx-cell__sub lx-mono">{formatValue(item.rule_id)}</div>
                    </td>
                    <td>
                      <div>{formatValue(item.expected)}</div>
                      <div className="lx-cell__sub">{t('escalations.evidence.actual')} {formatValue(item.actual)}</div>
                    </td>
                    <td>
                      <div>{formatValue(item.prediction_class)}</div>
                      <div className="lx-cell__sub lx-mono">
                        {item.prediction_bbox ? JSON.stringify(item.prediction_bbox) : t('escalations.evidence.noBbox')}
                      </div>
                    </td>
                    <td className="lx-num">
                      {formatValue(item.confidence)}
                      <div className="lx-cell__sub">{t('escalations.evidence.iou')} {formatValue(item.iou)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="lx-card" aria-label={t('escalations.decisions.aria', { id: issue.id })}>
        <header className="lx-card__head">
          <h2 className="lx-h2">{t('escalations.decisions.title')}</h2>
          <span className="lx-count">{tn('escalations.decisions.count', issue.review_decisions.length)}</span>
        </header>
        {issue.review_decisions.length === 0 ? (
          <div className="lx-card__body lx-muted">{t('escalations.decisions.none')}</div>
        ) : (
          <div className="lx-stack lx-card__body">
            {issue.review_decisions.map((decision) => (
              <article className="lx-decision" key={decision.id}>
                <div className="lx-row">
                  <span className="lx-badge lx-badge--info">{decision.decision}</span>
                  <strong>{t('escalations.common.userN', { id: decision.actor_user_id })}</strong>
                  <span className="lx-tag">{decision.actor_role}</span>
                  <time className="lx-cell__sub" dateTime={decision.recorded_at}>
                    {formatDateTime(decision.recorded_at)}
                  </time>
                </div>
                <p>{decision.reason || t('escalations.decisions.noReason')}</p>
                <div className="lx-hint">
                  Revision <span className="lx-mono">{decision.revision}</span> · Rule{' '}
                  <span className="lx-mono">{decision.rule_ids.join(', ') || '—'}</span> · Reference{' '}
                  <span className="lx-mono">{decision.reference_version || '—'}</span> ({decision.reference_match_status})
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function EscalationsWorkspace() {
  const { session, user, datasetId } = useAuth();
  const { t, tn } = useI18n();
  const queryClient = useQueryClient();
  const [runDraft, setRunDraft] = useState('');
  const [runId, setRunId] = useState<number | undefined>();
  const [filterError, setFilterError] = useState<MessageKey | null>(null);
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<Outcome>('confirm');
  const [ruleId, setRuleId] = useState('');
  const [correctLabel, setCorrectLabel] = useState('');
  const [reason, setReason] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [formError, setFormError] = useState<MessageKey | null>(null);
  const [afterAdjudication, setAfterAdjudication] = useState<AfterAdjudication>('none');
  const [savedCase, setSavedCase] = useState<Adjudication | null>(null);
  const [gapOpen, setGapOpen] = useState(false);
  const [createdGap, setCreatedGap] = useState<GuidelineGap | null>(null);
  const requestRef = useRef<{ body: string; key: string } | null>(null);
  const cursor = cursors.at(-1) ?? null;

  const activeRoles = rolesForDataset(session, datasetId);
  const isSuperAdmin = activeRoles.includes('super_admin');

  const listQuery = useQuery({
    queryKey: ['escalations', session?.user.id, datasetId, runId ?? null, cursor],
    queryFn: ({ signal }) => getEscalations({ runId, cursor, signal }),
    retry: false,
  });

  const nextCursor = cursorFrom(listQuery.data?.next);
  const issues = useMemo(() => listQuery.data?.results ?? [], [listQuery.data?.results]);
  const selected = useMemo(
    () => issues.find((issue) => issue.id === selectedId) ?? null,
    [issues, selectedId],
  );

  const escalatorId = useMemo(() => {
    if (!selected) return null;
    const escalations = selected.review_decisions.filter(
      (decision) => decision.decision === 'escalate' || decision.decision === 'uncertain',
    );
    return escalations.at(-1)?.actor_user_id ?? null;
  }, [selected]);
  const isOwnEscalation = !isSuperAdmin && escalatorId !== null && escalatorId === user?.id;

  const mutation = useMutation({
    mutationFn: ({ issueId, body, key }: { issueId: number; body: AdjudicationInput; key: string }) =>
      adjudicateIssue(issueId, body, key),
    retry: false,
    onSuccess: (decisionCase, variables) => {
      requestRef.current = null;
      setSavedCase(decisionCase);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['escalations'] });
      void queryClient.invalidateQueries({ queryKey: ['decision-cases'] });
      if (decisionCase.rework_id) void queryClient.invalidateQueries({ queryKey: ['rework'] });
      if (variables.body.outcome !== 'guideline_gap') setSelectedId(null);
    },
  });

  const selectIssue = (issue: EscalationIssue) => {
    setSelectedId(issue.id);
    setOutcome('confirm');
    setRuleId(issue.rule_ids?.[0] ?? issue.evidence.find((item) => item.rule_id)?.rule_id ?? '');
    setCorrectLabel('');
    setReason('');
    setOverrideReason('');
    setAfterAdjudication('none');
    setFormError(null);
    setSavedCase(null);
    setCreatedGap(null);
    mutation.reset();
    requestRef.current = null;
  };

  const applyRunFilter = (event: React.FormEvent) => {
    event.preventDefault();
    const value = runDraft.trim();
    if (value && !/^[1-9]\d*$/.test(value)) {
      setFilterError('escalations.error.runIdInvalid');
      return;
    }
    setFilterError(null);
    setRunId(value ? Number(value) : undefined);
    setCursors([null]);
    setSelectedId(null);
  };

  const submitAdjudication = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const cleanRule = ruleId.trim();
    const cleanReason = reason.trim();
    const cleanOverride = overrideReason.trim();
    if (!cleanRule || !cleanReason) {
      setFormError('escalations.error.ruleReasonRequired');
      return;
    }
    if (isOwnEscalation) {
      setFormError('escalations.error.ownEscalation');
      return;
    }

    const body: AdjudicationInput = {
      outcome,
      rule_id: cleanRule,
      reason: cleanReason,
      ...(correctLabel.trim() ? { correct_label: correctLabel.trim() } : {}),
      ...(cleanOverride ? { override_reason: cleanOverride } : {}),
      // request_rework chỉ hợp lệ với outcome confirm (contract MBE-02).
      after_adjudication: outcome === 'confirm' ? afterAdjudication : 'none',
    };
    const fingerprint = JSON.stringify(body);
    if (!requestRef.current || requestRef.current.body !== fingerprint) {
      requestRef.current = { body: fingerprint, key: makeIdempotencyKey() };
    }
    setFormError(null);
    mutation.mutate({ issueId: selected.id, body, key: requestRef.current.key });
  };

  const mutationCode = mutation.error instanceof ApiRequestError ? mutation.error.detail?.code : undefined;

  return (
    <div className="lx-stack">
      <div className="lx-cols">
        <section className="lx-card lx-side--list" aria-label={t('escalations.list.aria')} aria-busy={listQuery.isFetching}>
          <div className="lx-card__head">
            <h2 className="lx-h2">{t('escalations.list.pending')}</h2>
            <span className="lx-hint">{tn('escalations.list.caseCount', issues.length)}</span>
          </div>
          <form className="lx-toolbar" onSubmit={applyRunFilter}>
            <div className="lx-field lx-escalation-run-filter">
              <label className="lx-label" htmlFor="escalation-run">{t('escalations.filter.runLabel')}</label>
              <input
                id="escalation-run"
                className="lx-input lx-mono"
                inputMode="numeric"
                value={runDraft}
                onChange={(event) => setRunDraft(event.target.value)}
                placeholder={t('escalations.filter.runPlaceholder')}
              />
            </div>
            <button className="lx-btn lx-btn--primary" type="submit">{t('escalations.filter.apply')}</button>
            {runId && (
              <button
                className="lx-btn"
                type="button"
                onClick={() => {
                  setRunDraft('');
                  setRunId(undefined);
                  setCursors([null]);
                  setSelectedId(null);
                }}
              >
                {t('escalations.filter.clear')}
              </button>
            )}
            {filterError && <span className="lx-hint is-bad" role="alert">{t(filterError)}</span>}
          </form>

          {listQuery.isPending ? (
            <div className="lx-card__body lx-muted" role="status">{t('escalations.list.loadingEscalations')}</div>
          ) : listQuery.isError ? (
            <div className="lx-card__body">
              <div className="lx-callout" role="alert">
                <div className="lx-callout__text">
                  <strong>{t('escalations.list.loadErrorEscalations')}</strong>
                  <div>{errorMessage(listQuery.error)}</div>
                </div>
                <button className="lx-btn lx-btn--sm" type="button" onClick={() => listQuery.refetch()}>
                  {t('escalations.common.retry')}
                </button>
              </div>
            </div>
          ) : issues.length === 0 ? (
            <div className="lx-card__body lx-review-empty">
              {runId ? t('escalations.list.emptyRun', { id: runId }) : t('escalations.list.empty')}
            </div>
          ) : (
            <ul className="lx-list" aria-label={t('escalations.list.issuesAria')}>
              {issues.map((issue) => {
                const lastEscalation = issue.review_decisions
                  .filter((decision) => decision.decision === 'escalate' || decision.decision === 'uncertain')
                  .at(-1);
                return (
                  <li key={issue.id} aria-current={selected?.id === issue.id ? 'true' : undefined}>
                    <div className="lx-row lx-row--between">
                      <b className="lx-mono">{issueCode(issue.id)}</b>
                      <span className="lx-badge lx-badge--warning">
                        {lastEscalation?.decision === 'uncertain' ? t('escalations.reviewDecision.uncertain') : t('escalations.reviewDecision.escalate')}
                      </span>
                    </div>
                    <div className="lx-cell__main lx-mt-1">{labelOf(t, FAMILY_LABELS, issue.family)} · {issue.severity ? labelOf(t, SEVERITY_LABELS, issue.severity) : t('escalations.severity.none')}</div>
                    <div className="lx-cell__sub">
                      {labelOf(t, ORIGIN_LABELS, issue.origin)} · {labelOf(t, STATE_LABELS, issue.state)} · Rule {issue.rule_ids?.join(', ') || '—'} · {tn('escalations.list.evidenceCount', issue.evidence.length)} · {tn('escalations.decisions.count', issue.review_decisions.length)}
                    </div>
                    <button className="lx-btn lx-btn--sm lx-mt-1" type="button" onClick={() => selectIssue(issue)}>
                      {selected?.id === issue.id ? t('escalations.list.opened') : t('escalations.list.openCase')}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <footer className="lx-card__foot">
            <span>{tn('escalations.list.shown', issues.length, { page: cursors.length })}</span>
            <nav className="lx-pager" aria-label={t('escalations.list.pager')}>
              <button
                className="lx-btn lx-btn--sm"
                type="button"
                disabled={cursors.length === 1 || listQuery.isFetching}
                onClick={() => {
                  setCursors((current) => current.slice(0, -1));
                  setSelectedId(null);
                }}
              >
                {t('escalations.common.prevPage')}
              </button>
              <button
                className="lx-btn lx-btn--sm"
                type="button"
                disabled={!nextCursor || listQuery.isFetching}
                onClick={() => {
                  if (nextCursor) setCursors((current) => [...current, nextCursor]);
                  setSelectedId(null);
                }}
              >
                {t('escalations.common.nextPage')}
              </button>
            </nav>
          </footer>
        </section>

        <div className="lx-main lx-stack">
          {savedCase && (
            <div className="lx-callout lx-callout--info" role="status">
              <div className="lx-callout__text">
                <strong>{t('escalations.saved.title', { id: savedCase.id })}</strong> · Issue #{savedCase.issue_id} ·{' '}
                <span className="lx-mono">{savedCase.case_version}</span>
                {savedCase.rework_id ? (
                  <> · <Link className="lx-link" href="/review/rework">{t('escalations.saved.rework', { id: savedCase.rework_id })}</Link></>
                ) : null}
              </div>
            </div>
          )}

          {createdGap && (
            <div className="lx-callout lx-callout--info" role="status">
              <div className="lx-callout__text">
                <strong>{t('escalations.gap.created', { code: `GAP-${String(createdGap.id).padStart(3, '0')}` })}</strong>
                {createdGap.issue_id ? <> · Issue {issueCode(createdGap.issue_id)}</> : null} · {t('escalations.gap.rulePrefix')}{' '}
                <span className="lx-mono">{createdGap.rule_id}</span>
              </div>
            </div>
          )}

          {!selected && <AdjudicationEmptyDetail />}

          {selected && (
            <>
              <section className="lx-card" aria-label={t('escalations.form.aria', { id: selected.id })}>
                <div className="lx-card__head">
                  <h2 className="lx-h2"><span className="lx-mono">{issueCode(selected.id)}</span> · {labelOf(t, FAMILY_LABELS, selected.family)}</h2>
                  <Link className="lx-link lx-text-13" href="/review/workspace">{t('escalations.form.openWorkspace')}</Link>
                </div>
                <form className="lx-card__body lx-stack" onSubmit={submitAdjudication}>
                  <EscalationSummary issue={selected} />
                  <div className="lx-hint">{t('escalations.form.backendHint')}</div>
                  {isOwnEscalation && (
                    <div className="lx-callout" role="alert">
                      {t('escalations.form.ownEscalationAlert')}
                    </div>
                  )}
                  <fieldset className="lx-fieldset">
                    <legend className="lx-label">{t('escalations.form.outcome')}</legend>
                    <div className="lx-choices">
                      {OUTCOMES.map((option) => (
                        <label className="lx-choice" key={option.value} title={t(option.noteKey)}>
                          <input
                            type="radio"
                            name="outcome"
                            value={option.value}
                            checked={outcome === option.value}
                            onChange={() => setOutcome(option.value)}
                          />
                          <span>{t(option.labelKey)}</span>
                        </label>
                      ))}
                    </div>
                    <div className="lx-hint">{t(OUTCOMES.find((option) => option.value === outcome)!.noteKey)}</div>
                  </fieldset>
                  <div className="lx-grid lx-grid--3">
                    <div className="lx-field">
                      <label className="lx-label" htmlFor="adjudication-rule">{t('escalations.form.ruleRequired')}</label>
                      {/* TODO(backend): danh sách quy tắc để dùng dropdown như thiết kế; hiện nhập tay kèm gợi ý từ issue */}
                      <input
                        id="adjudication-rule"
                        className="lx-input lx-mono"
                        list="adjudication-rule-options"
                        value={ruleId}
                        onChange={(event) => setRuleId(event.target.value)}
                        required
                      />
                      <datalist id="adjudication-rule-options">
                        {[...new Set([...(selected.rule_ids ?? []), ...selected.evidence.flatMap((item) => (item.rule_id ? [item.rule_id] : []))])].map((id) => <option key={id} value={id} />)}
                      </datalist>
                    </div>
                    <div className="lx-field">
                      <label className="lx-label" htmlFor="adjudication-label">{t('escalations.form.label')}</label>
                      <input
                        id="adjudication-label"
                        className="lx-input"
                        value={correctLabel}
                        onChange={(event) => setCorrectLabel(event.target.value)}
                        list="adjudication-label-options"
                        maxLength={64}
                        placeholder={t('escalations.form.labelPlaceholder')}
                      />
                      <datalist id="adjudication-label-options">
                        {[...new Set(selected.evidence.flatMap((item) => (item.prediction_class ? [item.prediction_class] : [])))].map((label) => <option key={label} value={label} />)}
                      </datalist>
                    </div>
                    <div className="lx-field">
                      <label className="lx-label" htmlFor="adjudication-after">{t('escalations.form.after')}</label>
                      <select
                        id="adjudication-after"
                        className="lx-select"
                        disabled={outcome !== 'confirm'}
                        value={outcome === 'confirm' ? afterAdjudication : 'none'}
                        onChange={(event) => setAfterAdjudication(event.target.value as AfterAdjudication)}
                        aria-describedby="adjudication-after-hint"
                      >
                        <option value="request_rework">{t('escalations.form.after.rework')}</option>
                        <option value="none">{t('escalations.form.after.none')}</option>
                      </select>
                      <span id="adjudication-after-hint" className="lx-hint">
                        {outcome === 'confirm'
                          ? t('escalations.form.after.hintConfirm')
                          : t('escalations.form.after.hintOther')}
                      </span>
                    </div>
                  </div>
                  <div className="lx-field">
                    <label className="lx-label" htmlFor="adjudication-reason">{t('escalations.form.reasonRequired')}</label>
                    <textarea
                      id="adjudication-reason"
                      className="lx-textarea"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      placeholder={t('escalations.form.reasonPlaceholder')}
                      required
                    />
                  </div>
                  {isSuperAdmin && (
                    <div className="lx-field">
                      <label className="lx-label" htmlFor="adjudication-override">{t('escalations.form.override')}</label>
                      <textarea
                        id="adjudication-override"
                        className="lx-textarea"
                        value={overrideReason}
                        onChange={(event) => setOverrideReason(event.target.value)}
                        required
                      />
                    </div>
                  )}
                  {formError && <div className="lx-callout" role="alert">{t(formError)}</div>}
                  {mutation.isError && (
                    <div className="lx-callout" role="alert">
                      <div className="lx-callout__text">
                        <strong>{t('escalations.form.saveError')}{mutationCode ? ` (${mutationCode})` : ''}.</strong>
                        <div>{errorMessage(mutation.error)}</div>
                      </div>
                    </div>
                  )}
                  <div className="lx-actions lx-actions--end">
                    <button className="lx-btn" type="button" onClick={() => { setCreatedGap(null); setGapOpen(true); }}>{t('escalations.gap.create')}</button>
                    <button
                      className="lx-btn lx-btn--primary"
                      type="submit"
                      disabled={mutation.isPending || isOwnEscalation}
                    >
                      {mutation.isPending ? t('escalations.form.saving') : t('escalations.form.save')}
                    </button>
                  </div>
                </form>
              </section>
              <EscalationDetail issue={selected} />
            </>
          )}
        </div>
      </div>

      <DecisionCaseLookup initialIssueId={selected?.id ?? savedCase?.issue_id} />
      {gapOpen && selected && (
        <GuidelineGapModal
          issueId={selected.id}
          initialRule={ruleId.trim()}
          onClose={() => setGapOpen(false)}
          onCreated={(gap) => {
            setGapOpen(false);
            setCreatedGap(gap);
            void queryClient.invalidateQueries({ queryKey: ['guideline-gaps'] });
          }}
        />
      )}
    </div>
  );
}

'use client';

import React, { useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api/errors';
import {
  getDecisionCase,
  getDecisionCases,
  type DecisionCase,
  type DecisionCaseFilters,
} from '@/lib/escalations/api';
import { useAuth } from '@/lib/auth/auth-context';
import { useI18n } from '@/lib/i18n';

interface DecisionCaseLookupProps {
  initialIssueId?: number;
  compact?: boolean;
}

const EMPTY_FILTERS: DecisionCaseFilters = {};

/** Shared read-only Decision Case lookup for Escalations and Review Workspace. */
export function DecisionCaseLookup({
  initialIssueId,
  compact = false,
}: DecisionCaseLookupProps) {
  return (
    <DecisionCaseLookupPanel
      key={initialIssueId ?? 'empty'}
      initialIssueId={initialIssueId}
      compact={compact}
    />
  );
}

function DecisionCaseLookupPanel({
  initialIssueId,
  compact,
}: Required<Pick<DecisionCaseLookupProps, 'compact'>> & Pick<DecisionCaseLookupProps, 'initialIssueId'>) {
  const { session } = useAuth();
  const { t, formatDateTime } = useI18n();
  const id = useId();
  const initial = initialIssueId ? { issueId: initialIssueId } : EMPTY_FILTERS;
  const [draftIssue, setDraftIssue] = useState(initialIssueId ? String(initialIssueId) : '');
  const [draftRule, setDraftRule] = useState('');
  const [draftVersion, setDraftVersion] = useState('');
  const [filters, setFilters] = useState<DecisionCaseFilters>(initial);
  const [searched, setSearched] = useState(Boolean(initialIssueId));
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const query = useQuery({
    queryKey: ['decision-cases', session?.user.id, filters],
    queryFn: ({ signal }) => getDecisionCases(filters, signal),
    enabled: searched,
    retry: false,
  });
  const detailQuery = useQuery({
    queryKey: ['decision-case', selectedId],
    queryFn: ({ signal }) => getDecisionCase(selectedId!, signal),
    enabled: selectedId !== null,
    retry: false,
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const issueId = /^\d+$/.test(draftIssue.trim()) ? Number(draftIssue) : undefined;
    setFilters({
      ...(issueId ? { issueId } : {}),
      ...(draftRule.trim() ? { ruleId: draftRule.trim() } : {}),
      ...(draftVersion.trim() ? { version: draftVersion.trim() } : {}),
    });
    setSearched(true);
  };

  const reset = () => {
    setDraftIssue('');
    setDraftRule('');
    setDraftVersion('');
    setFilters(EMPTY_FILTERS);
    setSearched(false);
    setSelectedId(null);
  };

  const cases: DecisionCase[] = query.data ?? [];

  return (
    <section
      className={`lx-card lx-case-lookup${compact ? ' lx-case-lookup--compact' : ''}`}
      aria-label={t('escalations.lookup.title')}
      aria-busy={query.isFetching}
    >
      <header className="lx-card__head">
        <div>
          <h2 className="lx-h2">{t('escalations.lookup.title')}</h2>
          <div className="lx-hint">{t('escalations.lookup.hint')}</div>
        </div>
      </header>

      <form className="lx-toolbar lx-case-filters" role="search" onSubmit={submit}>
        <div className="lx-field">
          <label className="lx-label" htmlFor={`${id}-issue`}>{t('escalations.lookup.issueId')}</label>
          <input
            id={`${id}-issue`}
            className="lx-input lx-mono"
            inputMode="numeric"
            value={draftIssue}
            onChange={(event) => setDraftIssue(event.target.value)}
            placeholder={t('escalations.lookup.issuePlaceholder')}
          />
        </div>
        <div className="lx-field">
          <label className="lx-label" htmlFor={`${id}-rule`}>{t('escalations.lookup.ruleId')}</label>
          <input
            id={`${id}-rule`}
            className="lx-input lx-mono"
            value={draftRule}
            onChange={(event) => setDraftRule(event.target.value)}
            placeholder={t('escalations.lookup.rulePlaceholder')}
          />
        </div>
        <div className="lx-field">
          <label className="lx-label" htmlFor={`${id}-version`}>{t('escalations.lookup.version')}</label>
          <input
            id={`${id}-version`}
            className="lx-input lx-mono"
            value={draftVersion}
            onChange={(event) => setDraftVersion(event.target.value)}
            placeholder={t('escalations.lookup.versionPlaceholder')}
          />
        </div>
        <div className="lx-row lx-case-filters__actions">
          <button className="lx-btn lx-btn--primary" type="submit">{t('escalations.lookup.submit')}</button>
          {searched && <button className="lx-btn" type="button" onClick={reset}>{t('escalations.lookup.reset')}</button>}
        </div>
      </form>

      {!searched ? (
        <div className="lx-card__body lx-muted">{t('escalations.lookup.prompt')}</div>
      ) : query.isPending ? (
        <div className="lx-card__body lx-muted" role="status">{t('escalations.lookup.loading')}</div>
      ) : query.isError ? (
        <div className="lx-card__body">
          <div className="lx-callout" role="alert">
            <div className="lx-callout__text">
              <strong>{t('escalations.lookup.loadError')}</strong>
              <div>{errorMessage(query.error)}</div>
            </div>
            <button className="lx-btn lx-btn--sm" type="button" onClick={() => query.refetch()}>
              {t('escalations.common.retry')}
            </button>
          </div>
        </div>
      ) : cases.length === 0 ? (
        <div className="lx-card__body lx-muted">{t('escalations.lookup.empty')}</div>
      ) : (
        <div className="lx-scroll">
          <table className="lx-table" aria-label={t('escalations.lookup.resultsAria')}>
            <thead>
              <tr>
                <th>{t('escalations.lookup.col.case')}</th>
                <th>{t('escalations.lookup.col.issue')}</th>
                <th>{t('escalations.lookup.col.outcome')}</th>
                <th>{t('escalations.lookup.col.ruleLabel')}</th>
                <th>{t('escalations.lookup.col.reason')}</th>
                <th>{t('escalations.lookup.col.actor')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {cases.map((decisionCase) => (
                <tr key={decisionCase.id}>
                  <td>
                    <span className="lx-mono">#{decisionCase.id}</span>
                    <div className="lx-cell__sub lx-mono">{decisionCase.case_version}</div>
                  </td>
                  <td className="lx-mono">#{decisionCase.issue_id}</td>
                  <td><span className="lx-badge lx-badge--info">{decisionCase.outcome}</span></td>
                  <td>
                    <div className="lx-mono">{decisionCase.rule_id}</div>
                    <div className="lx-cell__sub">{decisionCase.correct_label || t('escalations.lookup.noRelabel')}</div>
                  </td>
                  <td>{decisionCase.reason}</td>
                  <td>
                    <span className="lx-mono">{t('escalations.common.userN', { id: decisionCase.actor_user_id })}</span>
                    <div className="lx-cell__sub">{formatDateTime(decisionCase.created_at)}</div>
                  </td>
                  <td className="r"><button className="lx-btn lx-btn--sm" type="button" onClick={() => setSelectedId(decisionCase.id)}>{t('escalations.lookup.detail')}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selectedId !== null && (
        <div className="lx-card__body lx-stack" aria-label={t('escalations.lookup.detailAria', { id: selectedId })}>
          <div className="lx-row lx-row--between"><h3 className="lx-h2">{t('escalations.lookup.detailTitle', { id: selectedId })}</h3><button className="lx-btn lx-btn--sm" type="button" onClick={() => setSelectedId(null)}>{t('escalations.common.close')}</button></div>
          {detailQuery.isPending && <p className="lx-muted" role="status">{t('escalations.lookup.detailLoading')}</p>}
          {detailQuery.isError && <div className="lx-callout" role="alert">{errorMessage(detailQuery.error)}</div>}
          {detailQuery.data && <dl className="lx-kv">
            <dt>{t('escalations.lookup.col.issue')}</dt><dd className="lx-mono">#{detailQuery.data.issue_id}</dd>
            <dt>{t('escalations.lookup.col.outcome')}</dt><dd>{detailQuery.data.outcome}</dd>
            <dt>{t('escalations.lookup.dt.rule')}</dt><dd className="lx-mono">{detailQuery.data.rule_id}</dd>
            <dt>{t('escalations.form.label')}</dt><dd>{detailQuery.data.correct_label ?? '—'}</dd>
            <dt>{t('escalations.lookup.dt.version')}</dt><dd className="lx-mono">{detailQuery.data.case_version}</dd>
            <dt>{t('escalations.lookup.col.reason')}</dt><dd>{detailQuery.data.reason}</dd>
            <dt>{t('escalations.lookup.dt.history')}</dt><dd>{detailQuery.data.history.length > 0 ? detailQuery.data.history.map(item => `${item.case_version}: ${item.outcome}`).join(' · ') : '—'}</dd>
          </dl>}
        </div>
      )}
    </section>
  );
}

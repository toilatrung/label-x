"use client";

import { useQuery } from "@tanstack/react-query";
import React, { useId, useState } from "react";
import { apiClient, ApiRequestError } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import type { components, operations } from "@/lib/api/contract";
import { canAccessGuidelines } from "@/lib/auth/roles";
import { useAuth } from "@/lib/auth/auth-context";
import { useI18n, type MessageKey } from "@/lib/i18n";

type GuidelineRule = components["schemas"]["GuidelineRule"];
type PaginatedGuidelineRuleList = components["schemas"]["PaginatedGuidelineRuleList"];
type IssueFamily = components["schemas"]["IssueFamily"];
type RulesQuery = NonNullable<operations["guidelines_rules_list"]["parameters"]["query"]>;

const FAMILY_OPTIONS: { value: IssueFamily; label: MessageKey }[] = [
  { value: "E1", label: "configuration.lookup.family.E1" },
  { value: "E2", label: "configuration.lookup.family.E2" },
  { value: "E3", label: "configuration.lookup.family.E3" },
  { value: "structural", label: "configuration.lookup.family.structural" },
];

export interface GuidelineRuleFilters {
  ruleId: string;
  version: string;
  family: IssueFamily | "";
  className: string;
}

const EMPTY_FILTERS: GuidelineRuleFilters = { ruleId: "", version: "", family: "", className: "" };

/** Lấy giá trị cursor từ URL next/previous do API trả về. */
function cursorFrom(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    return new URL(link, "http://localhost").searchParams.get("cursor");
  } catch {
    return null;
  }
}

async function fetchRules(filters: GuidelineRuleFilters, cursor: string | null, signal: AbortSignal): Promise<PaginatedGuidelineRuleList> {
  if (filters.ruleId) {
    const { data, error, response } = await apiClient.GET("/api/guidelines/rules/{rule_id}/", {
      params: { path: { rule_id: filters.ruleId }, query: filters.version ? { version: filters.version } : {} }, signal,
    });
    if (error || !data) throw new ApiRequestError(response.status, error, response.headers);
    return { results: [data], next: null, previous: null };
  }
  const query: RulesQuery = {};
  if (filters.version) query.version = filters.version;
  if (filters.family) query.family = filters.family;
  if (filters.className) query.class_name = filters.className;
  if (cursor) query.cursor = cursor;

  const { data, error, response } = await apiClient.GET("/api/guidelines/rules/", {
    params: { query }, signal,
  });
  if (error || !data) {
    throw new ApiRequestError(response.status, error, response.headers);
  }
  return data;
}

export interface GuidelineRuleLookupProps {
  initialFilters?: Partial<GuidelineRuleFilters>;
  compact?: boolean;
}

/** Read-only rule lookup for ModelsGuidelines and Workspace evidence panels. */
export function GuidelineRuleLookup({ initialFilters, compact = false }: GuidelineRuleLookupProps) {
  const initial: GuidelineRuleFilters = {
    ruleId: initialFilters?.ruleId?.trim() ?? "",
    version: initialFilters?.version?.trim() ?? "",
    family: initialFilters?.family ?? "",
    className: initialFilters?.className?.trim() ?? "",
  };
  return <RuleLookupPanel key={JSON.stringify(initial)} initial={initial} compact={compact} />;
}

function RuleLookupPanel({ initial, compact }: { initial: GuidelineRuleFilters; compact: boolean }) {
  const { t, formatNumber } = useI18n();
  const { session, hasPermission } = useAuth();
  const allowed = hasPermission(canAccessGuidelines);
  const id = useId();
  const [draft, setDraft] = useState<GuidelineRuleFilters>(initial);
  const [filters, setFilters] = useState<GuidelineRuleFilters>(initial);
  // Cursor của từng trang đã mở; phần tử đầu (null) là trang đầu tiên.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const pageIndex = cursors.length - 1;
  const cursor = cursors[pageIndex];

  const rulesQuery = useQuery({
    queryKey: ["guideline-rules", session?.user.id, filters, cursor],
    queryFn: ({ signal }) => fetchRules(filters, cursor, signal),
    enabled: allowed,
    retry: false,
  });

  const applyFilters = (next: GuidelineRuleFilters) => {
    setFilters(next);
    setCursors([null]);
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    applyFilters({ ...draft, ruleId: draft.ruleId.trim(), version: draft.version.trim(), family: draft.ruleId.trim() ? "" : draft.family, className: draft.ruleId.trim() ? "" : draft.className.trim() });
  };

  const onReset = () => {
    setDraft(EMPTY_FILTERS);
    applyFilters(EMPTY_FILTERS);
  };

  const rules: GuidelineRule[] = rulesQuery.data?.results ?? [];
  const versions = [...new Set(rules.map((rule) => rule.guideline_version))];
  const nextCursor = cursorFrom(rulesQuery.data?.next);
  const failure = rulesQuery.isError
    ? { title: t("configuration.lookup.loadFailed"), body: errorMessage(rulesQuery.error) }
    : null;
  const hasFilter = Boolean(filters.ruleId || filters.version || filters.family || filters.className);

  if (!allowed) return <div className="lx-callout" role="alert">{t("configuration.lookup.noPermission")}</div>;

  return (
    <div className={`lx-rule-lookup${compact ? " lx-rule-lookup--compact" : ""}`}>
      {failure && (
        <div className="lx-callout" role="alert">
          <div className="lx-callout__text">
            <strong>{failure.title}</strong>
            <div>{failure.body}</div>
          </div>
        </div>
      )}

      <section className="lx-card" aria-busy={rulesQuery.isFetching} aria-label={t("configuration.lookup.listAria")}>
        <header className="lx-card__head">
          <span className="lx-cell__main">{t("configuration.lookup.title")}</span>
          <span className="lx-subtle">
            Guideline version:{" "}
            <span className="lx-mono" data-testid="guideline-version">
              {versions.length ? versions.join(", ") : "—"}
            </span>
          </span>
        </header>

        <form className="lx-toolbar lx-guideline-filters" onSubmit={onSubmit} role="search">
          <div className="lx-field">
            <label className="lx-label" htmlFor={`${id}-rule`}>Rule ID</label>
            <input id={`${id}-rule`} className="lx-input lx-mono" value={draft.ruleId}
              onChange={event => setDraft({ ...draft, ruleId: event.target.value })} placeholder={t("configuration.lookup.ruleIdPlaceholder")} />
          </div>
          <div className="lx-field">
            <label className="lx-label" htmlFor={`${id}-family`}>{t("configuration.lookup.errorGroup")}</label>
            <select
              id={`${id}-family`}
              disabled={Boolean(draft.ruleId.trim())}
              className="lx-select lx-select--inline"
              value={draft.family}
              onChange={(event) => setDraft({ ...draft, family: event.target.value as GuidelineRuleFilters["family"] })}
            >
              <option value="">{t("configuration.lookup.allGroups")}</option>
              {FAMILY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{t(option.label)}</option>
              ))}
            </select>
          </div>
          <div className="lx-field">
            <label className="lx-label" htmlFor={`${id}-class`}>{t("configuration.lookup.className")}</label>
            <input
              id={`${id}-class`}
              disabled={Boolean(draft.ruleId.trim())}
              className="lx-input"
              value={draft.className}
              onChange={(event) => setDraft({ ...draft, className: event.target.value })}
              placeholder={t("configuration.lookup.classPlaceholder")}
            />
          </div>
          <div className="lx-field">
            <label className="lx-label" htmlFor={`${id}-version`}>{t('common.term.guidelineVersion')}</label>
            <input
              id={`${id}-version`}
              className="lx-input"
              value={draft.version}
              onChange={(event) => setDraft({ ...draft, version: event.target.value })}
              placeholder={t("configuration.lookup.latest")}
            />
          </div>
          <div className="lx-guideline-filters__actions">
            <button type="submit" className="lx-btn lx-btn--primary">{t("configuration.lookup.filter")}</button>
            {hasFilter && (
              <button type="button" className="lx-btn" onClick={onReset}>{t("configuration.lookup.clear")}</button>
            )}
          </div>
        </form>
        {draft.ruleId.trim() && <p className="lx-hint lx-rule-lookup__note">{t("configuration.lookup.exactNote")}</p>}

        <div className="lx-scroll">
          <table className="lx-table lx-guideline-table-rules">
            <thead>
              <tr>
                <th className="lx-guideline-col-id">Rule ID</th>
                <th className="lx-guideline-col-section">{t("configuration.lookup.col.section")}</th>
                <th>{t("configuration.lookup.col.content")}</th>
              </tr>
            </thead>
            <tbody>
              {rulesQuery.isPending ? (
                <tr><td colSpan={3} className="c lx-subtle lx-guideline-empty">{t("configuration.loading")}</td></tr>
              ) : failure ? (
                <tr><td colSpan={3} className="c lx-subtle lx-guideline-empty">{failure.title}.</td></tr>
              ) : rules.length === 0 ? (
                <tr>
                  <td colSpan={3} className="c lx-subtle lx-guideline-empty">
                    {hasFilter ? t("configuration.lookup.noMatch") : t("configuration.lookup.noneLoaded")}
                  </td>
                </tr>
              ) : (
                rules.map((rule) => (
                  <tr key={`${rule.guideline_version}:${rule.rule_id}`}>
                    <td><span className="lx-mono">{rule.rule_id}</span><div className="lx-cell__sub">{rule.guideline_version}</div></td>
                    <td className="lx-muted">{rule.section || "—"}</td>
                    <td className="lx-guideline-rule-content">{rule.content}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <footer className="lx-card__foot">
          <span>
            {t("configuration.lookup.pageInfo", { page: formatNumber(pageIndex + 1), count: formatNumber(rules.length) })}
          </span>
          <nav className="lx-pager" aria-label={t("configuration.lookup.pager")}>
            <button
              type="button"
              className="lx-btn lx-btn--sm"
              disabled={pageIndex === 0 || rulesQuery.isFetching}
              onClick={() => setCursors(cursors.slice(0, -1))}
            >
              {t("configuration.rules.prev")}
            </button>
            <button
              type="button"
              className="lx-btn lx-btn--sm"
              disabled={!nextCursor || rulesQuery.isFetching || rulesQuery.isError}
              onClick={() => nextCursor && setCursors([...cursors, nextCursor])}
            >
              {t("configuration.rules.next")}
            </button>
          </nav>
        </footer>
      </section>
    </div>
  );
}

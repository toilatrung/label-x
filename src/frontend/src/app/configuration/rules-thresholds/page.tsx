"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AuthGuard } from "@/components/auth/AuthGuard";
import { AppShell } from "@/components/layout/AppShell";
import { RulesPolicyCard } from "@/components/configuration/RulesPolicyCard";
import { EngineThresholdsTable } from "@/components/execution/EngineThresholdsTable";
import { apiClient, ApiRequestError } from "@/lib/api/client";
import { errorMessage } from "@/lib/api/errors";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth/auth-context";
import { canAccessConfiguration, canAccessGuidelines } from "@/lib/auth/roles";
import type { components } from "@/lib/api/contract";

type PaginatedMappingList = components["schemas"]["PaginatedRuleMappingList"];
type ConfigVersion = components["schemas"]["ConfigVersion"];

function cursorFrom(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    return new URL(link, "http://localhost").searchParams.get("cursor");
  } catch {
    return null;
  }
}

async function fetchMappings(cursor: string | null): Promise<PaginatedMappingList> {
  const query: Record<string, string> = {};
  if (cursor) query.cursor = cursor;
  const { data, error, response } = await apiClient.GET("/api/guidelines/mappings/", {
    params: { query },
  });
  if (error || !data) throw new ApiRequestError(response.status, error, response.headers);
  return data;
}

async function fetchPublishedConfig(): Promise<ConfigVersion | null> {
  const { data, error, response } = await apiClient.GET("/api/config-versions/", {
    params: { query: { status: "published" } },
  });
  if (error || !data) throw new ApiRequestError(response.status, error, response.headers);
  const configs = data.results ?? [];
  return configs.length > 0 ? configs[0] : null;
}

function RulesThresholds() {
  const { t, formatNumber } = useI18n();
  const { hasPermission } = useAuth();
  const canViewConfig = hasPermission(canAccessConfiguration);

  const [blockedAction, setBlockedAction] = useState<string | null>(null);
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const pageIndex = cursors.length - 1;
  const cursor = cursors[pageIndex];

  const mappingQuery = useQuery({
    queryKey: ["guideline-mappings", cursor],
    queryFn: () => fetchMappings(cursor),
    retry: false,
  });

  const configQuery = useQuery({
    queryKey: ["published-config-version"],
    queryFn: fetchPublishedConfig,
    enabled: canViewConfig,
    retry: false,
  });

  const mappingFailure = mappingQuery.isError ? errorMessage(mappingQuery.error) : null;
  const configFailure = configQuery.isError ? errorMessage(configQuery.error) : null;

  const mappings = mappingQuery.data?.results ?? [];
  const nextCursor = cursorFrom(mappingQuery.data?.next);

  return (
    <div className="lx-page">
      <div className="lx-head">
        <div className="lx-head__text">
          <h1 className="lx-h1">{t("configuration.rules.title")}</h1>
          <p className="lx-lead">
            {t("configuration.rules.lead")}
          </p>
        </div>
        <div className="lx-actions">
          <span className="lx-hint">{t("configuration.rules.currentConfig")}</span>
          {/* TODO(backend): POST /api/config-versions/ (lưu thành phiên bản mới); nút chặn, không gọi API giả */}
          <button type="button" className="lx-btn lx-btn--primary" disabled={!canViewConfig} onClick={() => setBlockedAction(t("configuration.rules.saveAs"))}>{t("configuration.rules.saveAs")}</button>
        </div>
      </div>

      <RulesPolicyCard blockedAction={blockedAction} onBlocked={setBlockedAction} canWrite={canViewConfig}
        rulesExtra={<>

      {mappingFailure && (
        <div className="lx-callout" role="alert">
          <strong>{t("configuration.rules.mappingFailed")}</strong>
          <div>{mappingFailure}</div>
        </div>
      )}

      {/* 1. Ngưỡng engine chỉ đọc từ API thật (T-029) */}
      <EngineThresholdsTable
        config={configQuery.data ?? null}
        isLoading={configQuery.isLoading}
        error={configFailure}
        hasPermission={canViewConfig}
      />

      {/* 2. Mapping guideline tĩnh nạp theo CR-107 */}
      <section className="lx-card" aria-label={t("configuration.rules.mappingAria")}>
        <header className="lx-card__head">
          <span className="lx-cell__main">{t("configuration.rules.mapping")}</span>
          <span className="lx-subtle">{t("configuration.rules.readOnly")}</span>
        </header>
        <div className="lx-scroll">
          <table className="lx-table">
            <thead>
              <tr>
                <th>{t("configuration.rules.col.errorGroup")}</th>
                <th>{t("configuration.rules.col.class")}</th>
                <th>{t("configuration.rules.col.pairedClass")}</th>
                <th>Rule ID</th>
                <th>{t('common.term.version')}</th>
              </tr>
            </thead>
            <tbody>
              {mappingQuery.isLoading ? (
                <tr>
                  <td colSpan={5} className="c lx-subtle">
                    {t("configuration.loading")}
                  </td>
                </tr>
              ) : mappingFailure ? null : mappings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="c lx-subtle">
                    {t("configuration.rules.noMapping")}
                  </td>
                </tr>
              ) : (
                mappings.map((mapping, index) => (
                  <tr
                    key={`${mapping.guideline_version}-${mapping.error_group}-${mapping.class_name}-${mapping.paired_class}-${mapping.rule_id}-${index}`}
                  >
                    <td>{mapping.error_group || t("configuration.rules.all")}</td>
                    <td>{mapping.class_name || t("configuration.rules.all")}</td>
                    <td>{mapping.paired_class || t("configuration.rules.all")}</td>
                    <td>
                      <span className="lx-mono">{mapping.rule_id}</span>
                    </td>
                    <td>
                      <span className="lx-mono">{mapping.guideline_version}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <footer className="lx-card__foot">
          <span>
            {t("configuration.rules.pageInfo", { page: formatNumber(pageIndex + 1), count: formatNumber(mappings.length) })}
          </span>
          <nav className="lx-pager" aria-label={t("configuration.rules.pager")}>
            <button
              type="button"
              className="lx-btn lx-btn--subtle"
              disabled={pageIndex === 0 || mappingQuery.isFetching}
              onClick={() => setCursors(cursors.slice(0, -1))}
            >
              {t("configuration.rules.prev")}
            </button>
            <button
              type="button"
              className="lx-btn lx-btn--subtle"
              disabled={!nextCursor || mappingQuery.isFetching || mappingQuery.isError}
              onClick={() => nextCursor && setCursors([...cursors, nextCursor])}
            >
              {t("configuration.rules.next")}
            </button>
          </nav>
        </footer>
      </section>
        </>} />
    </div>
  );
}

export default function RulesThresholdsPage() {
  const { t } = useI18n();
  return (
    <AuthGuard
      permissionCheck={canAccessGuidelines}
      requiredPermissionName={t("configuration.permission.guidelines")}
    >
      <AppShell activeKey="configuration">
        <RulesThresholds />
      </AppShell>
    </AuthGuard>
  );
}

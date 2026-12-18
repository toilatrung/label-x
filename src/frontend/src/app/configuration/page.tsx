'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { apiClient, ApiRequestError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { useI18n, type MessageKey } from '@/lib/i18n';
import type { components } from '@/lib/api/contract';
import { canAccessConfiguration, ROLE_LABELS } from '@/lib/auth/roles';
import type { UserRole } from '@/types/auth';
import { useAuth } from '@/lib/auth/auth-context';
import { getReviewPolicy } from '@/lib/review/policy-api';

type WorkflowPermissions = components['schemas']['WorkflowPermissions'];

// Thiết kế chỉ hiển thị năm vai trò; Product Owner và Data/Model Owner không có cột trong WorkflowPermissions.dc.html.
const ROLE_ORDER: UserRole[] = ['annotator', 'reviewer', 'qa_lead', 'qc_admin', 'super_admin'];

// Mã quyền từ API → KEY nhãn theo thiết kế. Mã lạ giữ nguyên để không che dữ liệu thật.
const PERMISSION_KEYS: Record<string, MessageKey> = {
  none: 'configuration.permission.none', yes: 'configuration.permission.yes', limited: 'configuration.permission.limited',
  full_including_permissions: 'configuration.permission.full_including_permissions',
  view: 'configuration.permission.view', view_assigned: 'configuration.permission.view_assigned',
  view_all: 'configuration.permission.view_all', view_kpi: 'configuration.permission.view_kpi',
  run_view: 'configuration.permission.run_view', configure: 'configuration.permission.configure',
  run_configure: 'configuration.permission.run_configure',
  review: 'configuration.permission.review', review_monitor: 'configuration.permission.review_monitor',
  execute: 'configuration.permission.execute',
  request_verify: 'configuration.permission.request_verify', request_monitor: 'configuration.permission.request_monitor',
  execute_verify: 'configuration.permission.execute_verify',
  override_with_reason: 'configuration.permission.override_with_reason', participate: 'configuration.permission.participate',
  manage: 'configuration.permission.manage', manage_configure: 'configuration.permission.manage_configure',
  authorized: 'configuration.permission.authorized',
};

async function fetchWorkflowPermissions(): Promise<WorkflowPermissions> {
  const { data, error, response } = await apiClient.GET('/api/auth/workflow-permissions/');
  if (error || !data) throw new ApiRequestError(response.status, error, response.headers);
  return data;
}

function WorkflowPermissionsView() {
  const { t } = useI18n();
  const permissionLabel = (code: string) => (PERMISSION_KEYS[code] ? t(PERMISSION_KEYS[code]) : code);
  const functionLabel = (name: string) => name.replace(' & ', t('configuration.workflow.and'));
  const { session, datasetId } = useAuth();
  const query = useQuery({ queryKey: ['workflow-permissions'], queryFn: fetchWorkflowPermissions, retry: false });
  const policyQuery = useQuery({
    queryKey: ['review-policy', session?.user.id, datasetId],
    queryFn: ({ signal }) => getReviewPolicy(datasetId, signal),
    enabled: Boolean(session),
    retry: false,
  });
  const data = query.data;
  return (
    <div className="lx-page">
      <div className="lx-head"><div className="lx-head__text">
        <h1 className="lx-h1">{t('configuration.workflow.title')}</h1>
        <p className="lx-lead">{t('configuration.workflow.lead')}</p>
      </div></div>
      {query.isError && <div className="lx-callout" role="alert">
        <strong>{t('configuration.workflow.loadFailed')}</strong><div>{errorMessage(query.error)}</div>
      </div>}
      <div className="lx-cols">
        <section className="lx-card lx-main" aria-label={t('configuration.workflow.byRole')}>
          <div className="lx-card__head"><h2 className="lx-h2">{t('configuration.workflow.byRole')}</h2></div>
          <div className="lx-scroll">
            <table className="lx-table lx-matrix lx-table--min-760">
              <thead><tr><th>{t('configuration.workflow.function')}</th>{ROLE_ORDER.map(role => <th key={role} className="c">{ROLE_LABELS[role]}</th>)}</tr></thead>
              <tbody>
                {query.isLoading && <tr><td colSpan={ROLE_ORDER.length + 1}>{t('configuration.loading')}</td></tr>}
                {data && data.matrix.length === 0 && <tr><td colSpan={ROLE_ORDER.length + 1} className="lx-subtle">{t('configuration.workflow.empty')}</td></tr>}
                {data?.matrix.map(row => <tr key={row.function}>
                  <td className="lx-cell__main">{functionLabel(row.function)}</td>
                  {ROLE_ORDER.map(role => {
                    const code = row.roles[role];
                    return <td key={role} className={`c ${code === 'none' ? 'lx-no' : 'lx-yes'}`}>{permissionLabel(code)}</td>;
                  })}
                </tr>)}
              </tbody>
            </table>
          </div>
        </section>
        <aside className="lx-card lx-side" aria-label={t('configuration.workflow.rules')}>
          <div className="lx-card__head"><h2 className="lx-h2">{t('configuration.workflow.rules')}</h2></div>
          <div className="lx-card__body lx-stack lx-stack--rows">
            {/* TODO(backend): PATCH /api/auth/workflow-permissions/rules/{rule}/ (bật/tắt quy tắc); công tắc chỉ phản ánh `enforced`, không ghi */}
            {data?.rules.map(rule => <div key={rule.rule} className="lx-row lx-row--between lx-row--nowrap">
              <div>
                <div className="lx-cell__main">{rule.name}</div>
                <div className="lx-hint">{rule.description}</div>
                <span className={rule.enforced ? 'lx-badge lx-badge--success' : 'lx-badge'}>{rule.enforced ? t('configuration.workflow.enforced') : t('configuration.workflow.pending')}</span>
              </div>
              <label className="lx-switch"><input type="checkbox" checked={rule.enforced} disabled readOnly aria-label={rule.name} /><span></span></label>
            </div>)}
          </div>
        </aside>
      </div>
      <section className="lx-card" aria-label={t('configuration.policy.title')}>
        <header className="lx-card__head"><div><h2 className="lx-h2">{t('configuration.policy.title')}</h2><span className="lx-hint">{t('configuration.policy.hint')}</span></div>{policyQuery.data && <span className="lx-badge lx-badge--success">{policyQuery.data.decision_status}</span>}</header>
        {policyQuery.isPending && <div className="lx-card__body lx-muted" role="status">{t('configuration.policy.loading')}</div>}
        {policyQuery.isError && <div className="lx-card__body"><div className="lx-callout" role="alert"><strong>{t('configuration.policy.loadFailed')}</strong><div>{errorMessage(policyQuery.error)}</div></div></div>}
        {policyQuery.data && <div className="lx-card__body"><dl className="lx-kv">
          <dt>{t('configuration.policy.version')}</dt><dd className="lx-mono">{policyQuery.data.policy_version}</dd>
          <dt>{t('configuration.policy.leaseTtl')}</dt><dd>{t('configuration.policy.seconds', { n: policyQuery.data.lease_ttl_seconds })}</dd>
          <dt>{t('configuration.policy.resume')}</dt><dd>{t('configuration.policy.seconds', { n: policyQuery.data.resume_reservation_seconds })}</dd>
          <dt>{t('configuration.policy.idleThreshold')}</dt><dd>{t('configuration.policy.seconds', { n: policyQuery.data.idle_threshold_seconds })}</dd>
          <dt>{t('configuration.policy.idleRule')}</dt><dd className="lx-mono">{policyQuery.data.idle_gap_rule}</dd>
          <dt>{t('configuration.policy.renewOn')}</dt><dd className="lx-mono">{policyQuery.data.renew_on}</dd>
          <dt>{t('configuration.policy.exclusion')}</dt><dd>{policyQuery.data.immediate_exclusion_reasons.join(', ') || '—'}</dd>
        </dl></div>}
      </section>
    </div>
  );
}

export default function ConfigurationPage() {
  const { t } = useI18n();
  return <AuthGuard permissionCheck={canAccessConfiguration} requiredPermissionName={t('configuration.permission.config')}>
    <AppShell activeKey="configuration"><WorkflowPermissionsView /></AppShell>
  </AuthGuard>;
}

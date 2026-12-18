'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { canAccessReports } from '@/lib/auth/roles';
import { useT } from '@/lib/i18n';
import { ReleaseHistoryBody } from '@/components/reports/ReleaseHistoryView';

export default function ReleaseHistoryPage() {
  const t = useT();
  const header = (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('reports.releases.title')}</h1>
        <p className="lx-lead">{t('reports.releases.lead')}</p>
      </div>
    </div>
  );
  return (
    <AuthGuard permissionCheck={canAccessReports} requiredPermissionName={t('reports.permission')}>
      <AppShell activeKey="reports" flowStep={3} pageHeader={header}>
        <ReleaseHistoryBody />
      </AppShell>
    </AuthGuard>
  );
}

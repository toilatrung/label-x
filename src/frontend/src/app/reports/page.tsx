'use client';

import React, { Suspense } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { canAccessReports } from '@/lib/auth/roles';
import { useT } from '@/lib/i18n';
import { QualityReportBody, QualityReportHeader } from '@/components/reports/QualityReportView';

export default function QualityReportPage() {
  const t = useT();
  return (
    <AuthGuard permissionCheck={canAccessReports} requiredPermissionName={t('reports.permission')}>
      <Suspense fallback={<div>{t('reports.report.loading')}</div>}>
        <AppShell activeKey="reports" flowStep={1} pageHeader={<QualityReportHeader />}>
          <QualityReportBody />
        </AppShell>
      </Suspense>
    </AuthGuard>
  );
}

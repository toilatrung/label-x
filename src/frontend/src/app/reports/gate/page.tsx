'use client';

import React, { Suspense } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { canAccessReports } from '@/lib/auth/roles';
import { useT } from '@/lib/i18n';
import { QualityGateBody, QualityGateHeader } from '@/components/reports/QualityGateView';

export default function QualityGatePage() {
  const t = useT();
  return (
    <AuthGuard permissionCheck={canAccessReports} requiredPermissionName={t('reports.permission')}>
      <Suspense fallback={<div>{t('reports.gate.loading')}</div>}>
        <AppShell activeKey="reports" flowStep={2} pageHeader={<QualityGateHeader />}>
          <QualityGateBody />
        </AppShell>
      </Suspense>
    </AuthGuard>
  );
}

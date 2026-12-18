'use client';

import React, { Suspense } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { canAccessCalibration } from '@/lib/auth/roles';
import { useT } from '@/lib/i18n';
import { PerformanceHeader, PerformanceBody } from '@/components/calibration/PerformanceView';

export default function PerformanceEvaluationPage() {
  const t = useT();
  return (
    <AuthGuard permissionCheck={canAccessCalibration} requiredPermissionName={t('calibration.page.permission')}>
      <Suspense fallback={<div>{t('calibration.performance.loadingPage')}</div>}>
        <AppShell activeKey="calibration" showFlowNav={false} pageHeader={<PerformanceHeader />}>
          <PerformanceBody />
        </AppShell>
      </Suspense>
    </AuthGuard>
  );
}

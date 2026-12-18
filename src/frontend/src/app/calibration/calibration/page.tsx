'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { canAccessCalibration } from '@/lib/auth/roles';
import { useT } from '@/lib/i18n';
import { CalibrationHeader, CalibrationBody } from '@/components/calibration/CalibrationView';

export default function CalibrationPage() {
  const t = useT();
  return (
    <AuthGuard permissionCheck={canAccessCalibration} requiredPermissionName={t('calibration.page.permission')}>
      <AppShell activeKey="calibration" showFlowNav={false} pageHeader={<CalibrationHeader />}>
        <CalibrationBody />
      </AppShell>
    </AuthGuard>
  );
}

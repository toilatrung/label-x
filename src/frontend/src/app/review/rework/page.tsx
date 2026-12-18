'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { ReworkTracking } from '@/components/review/ReworkTracking';
import { canAccessRework } from '@/lib/auth/roles';
import { useI18n } from '@/lib/i18n';

export default function ReworkTrackingPage() {
  const { t } = useI18n();
  return (
    <AuthGuard
      permissionCheck={canAccessRework}
      requiresIdentity
      requiredPermissionName={t('review.queues.reworkPage.permission')}
    >
      <AppShell
        activeKey="review"
        flowStep={3}
        pageHeader={
          <div className="lx-head">
            <div className="lx-head__text">
              <h1 className="lx-h1">{t('review.queues.reworkPage.title')}</h1>
              <p className="lx-lead">{t('review.queues.reworkPage.lead')}</p>
            </div>
          </div>
        }
      >
        <div className="lx-page"><ReworkTracking /></div>
      </AppShell>
    </AuthGuard>
  );
}

'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { EscalationsDesign } from '@/components/escalations/EscalationsDesign';
import { canAccessEscalations } from '@/lib/auth/roles';
import { useT } from '@/lib/i18n';

export default function EscalationsPage() {
  const t = useT();
  return (
    <AuthGuard
      permissionCheck={canAccessEscalations}
      requiresIdentity
      requiredPermissionName={t('escalations.page.permission')}
    >
      <AppShell activeKey="escalations">
        <EscalationsDesign />
      </AppShell>
    </AuthGuard>
  );
}

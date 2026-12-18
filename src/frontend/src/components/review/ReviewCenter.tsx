'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { canAccessReview } from '@/lib/auth/roles';
import { ReviewQueues } from './ReviewQueues';
import type { LeaseGrant } from '@/lib/review/types';
import { useAuth } from '@/lib/auth/auth-context';
import { useT } from '@/lib/i18n';

export function ReviewCenter({ resumeWorkspace = false, initialGrant }: { resumeWorkspace?: boolean; initialGrant?: LeaseGrant } = {}) {
  const { session } = useAuth();
  const t = useT();
  const [workspaceState, setWorkspaceState] = useState<{
    isOpen: boolean;
    frameId?: number;
    runId?: number | null;
    leaseId?: number;
    taskCvatId?: number;
  }>({ isOpen: false });

  const pageHeader = workspaceState.isOpen ? (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('review.center.workspaceTitle')}</h1>
        <p className="lx-lead">
          {t('review.center.workspaceLead')}
        </p>
      </div>
      <div className="lx-actions">
        <span className="lx-hint">
          {workspaceState.frameId ? `Frame #${workspaceState.frameId}` : ''}
          {workspaceState.taskCvatId ? ` · Task #${workspaceState.taskCvatId}` : ''}
          {workspaceState.runId != null ? ` · Run #${workspaceState.runId}` : ''}
          {` · ${session?.user?.display_name || session?.user?.username || t('review.center.defaultReviewer')}`}
        </span>
      </div>
    </div>
  ) : (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('review.center.title')}</h1>
        <p className="lx-lead">
          {t('review.center.lead')}
        </p>
      </div>
    </div>
  );

  return (
    <AuthGuard
      permissionCheck={canAccessReview}
      requiresIdentity
      requiredPermissionName={t('review.center.requiredPermission')}
    >
      <AppShell
        activeKey="review"
        flowStep={workspaceState.isOpen ? 2 : 1}
        pageHeader={pageHeader}
      >
        <ReviewQueues initialGrant={initialGrant} resumeWorkspace={resumeWorkspace} onWorkspaceStateChange={setWorkspaceState} />
      </AppShell>
    </AuthGuard>
  );
}

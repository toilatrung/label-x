'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { canAccessReview } from '@/lib/auth/roles';
import { useAuth } from '@/lib/auth/auth-context';
import { ReviewWorkspace } from '@/components/review/ReviewWorkspace';
import { ReviewCenter } from '@/components/review/ReviewCenter';
import { useQuery } from '@tanstack/react-query';
import { getCurrentLease } from '@/lib/review/api';
import { errorMessage } from '@/lib/api/errors';
import { ReviewWorkspaceEmpty } from '@/components/review/ReviewWorkspaceEmpty';
import { ReviewDatasetPicker } from '@/components/review/ReviewDatasetPicker';
import { useT } from '@/lib/i18n';

function ResumeInspection() {
  const t = useT();
  const { session, datasetId } = useAuth();
  const current = useQuery({
    queryKey: ['review-current-lease', session?.user.id, datasetId],
    queryFn: ({ signal }) => getCurrentLease(datasetId!, signal),
    enabled: !!datasetId && !!session,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (!datasetId) return <AppShell activeKey="review" flowStep={2}><ReviewDatasetPicker /></AppShell>;
  if (current.isPending || current.isFetching) return <div role="status">{t('review.workspace.page.resuming')}</div>;
  if (current.isError) return <div role="alert">{errorMessage(current.error)} <button type="button" onClick={() => current.refetch()}>{t('review.workspace.page.retry')}</button></div>;
  if (!current.data) return <AppShell activeKey="review" flowStep={2}><ReviewWorkspaceEmpty /></AppShell>;
  return <ReviewCenter key={`${session?.user.id}:${datasetId}:${current.data.lease.id}`} resumeWorkspace initialGrant={current.data} />;
}

function ReviewWorkspaceContent() {
  const t = useT();
  const searchParams = useSearchParams();
  const { session } = useAuth();

  const frameIdParam = searchParams.get('frame_id');
  const frameId =
    frameIdParam &&
    /^\d+$/.test(frameIdParam.trim()) &&
    Number.isSafeInteger(Number(frameIdParam)) &&
    Number(frameIdParam) > 0
      ? Number(frameIdParam)
      : null;

  // In accordance with T-037 requirement:
  // URL parameters do NOT grant writable lease authority.
  // No lease object, holder_user_id or expires_at may be fabricated.
  // Direct URL navigation without a verified LeaseGrant handoff from T-034 ReviewQueues
  // opens the workspace in read-only inspection mode (initialLease = null).
  const initialLease = null;

  const pageHeaderNode = (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('review.workspace.page.title')}</h1>
        <p className="lx-lead">
          {t('review.workspace.page.lead')}
        </p>
      </div>
      <div className="lx-actions">
        <span className="lx-hint">
          {frameId ? `Frame #${frameId} · ` : ''}{session?.user?.display_name || t('review.workspace.page.reviewer')}
        </span>
        <Link href="/review" className="lx-btn">
          {t('review.workspace.page.backToQueue')}
        </Link>
      </div>
    </div>
  );

  if (!frameId) return <ResumeInspection />;

  return (
    <AppShell activeKey="review" flowStep={2} pageHeader={pageHeaderNode}>
      <ReviewWorkspace frameId={frameId} initialLease={initialLease} />
    </AppShell>
  );
}

export default function ReviewWorkspacePage() {
  const t = useT();
  return (
    <AuthGuard
      permissionCheck={canAccessReview}
      requiresIdentity
      requiredPermissionName={t('review.workspace.page.permission')}
    >
      <Suspense
        fallback={
          <div className="lx-card lx-card__body lx-ws__empty">
            {t('review.workspace.page.loading')}
          </div>
        }
      >
        <ReviewWorkspaceContent />
      </Suspense>
    </AuthGuard>
  );
}

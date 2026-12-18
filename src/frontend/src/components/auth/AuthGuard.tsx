'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth/auth-context';
import type { UserRole } from '@/types/auth';
import { useT } from '@/lib/i18n';
import { ForbiddenView } from './ForbiddenView';

interface AuthGuardProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  permissionCheck?: (role: UserRole) => boolean;
  requiredPermissionName?: string;
  requiresIdentity?: boolean;
}

export function AuthGuard({ children, allowedRoles, permissionCheck, requiredPermissionName,
  requiresIdentity = false }: AuthGuardProps) {
  const { session, isAuthenticated, isLoading, hasPermission, authError } = useAuth();
  const router = useRouter();
  const t = useT();

  React.useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/login');
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) return <div className="lx-card lx-card__body">
    {t('auth.guard.loading')}
  </div>;
  if (!session) return null;

  const isSuperAdmin = session.roles.some(r => r.role === 'super_admin' && r.dataset_id === null);
  if (requiresIdentity && !isSuperAdmin && session.identity_mapping.status !== 'mapped') return <ForbiddenView
    reason={t('auth.guard.identityMissing')}
    errorCode="IDENTITY_MAPPING_MISSING" />;
  if (!hasPermission((role) => (!allowedRoles || allowedRoles.includes(role)) &&
    (!permissionCheck || permissionCheck(role)), requiresIdentity)) return <ForbiddenView
    requiredPermission={requiredPermissionName}
    reason={t('auth.guard.noPermission')} />;

  return <>{authError && <div role="alert" className="lx-callout">
    {authError}
  </div>}{children}</>;
}

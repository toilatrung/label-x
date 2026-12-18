'use client';

import type { UserRole } from '@/types/auth';
import { useT } from '@/lib/i18n';
import { ROLE_LABELS } from './roles';

/** Translated role name; a missing role reads as "no role in this scope". */
export function useRoleLabel(): (role: UserRole | null | undefined) => string {
  const t = useT();
  return role => t(role ? ROLE_LABELS[role] : 'common.noRoleInScope');
}

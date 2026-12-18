import type { AuthSession, UserRole } from '@/types/auth';
import type { MessageKey } from '@/lib/i18n';

/** Message keys of the role names; translate with `t(ROLE_LABELS[role])` or `useRoleLabel()` (lib/auth/useRoleLabel.ts). */
export const ROLE_LABELS: Record<UserRole, MessageKey> = {
  super_admin: 'common.role.super_admin',
  qc_admin: 'common.role.qc_admin',
  qa_lead: 'common.role.qa_lead',
  reviewer: 'common.role.reviewer',
  annotator: 'common.role.annotator',
  product_owner: 'common.role.product_owner',
  data_model_owner: 'common.role.data_model_owner',
};

export const ROLE_CODES: Record<UserRole, string> = {
  super_admin: 'SA',
  qc_admin: 'AD',
  qa_lead: 'QA',
  reviewer: 'RV',
  annotator: 'AN',
  product_owner: 'PO',
  data_model_owner: 'DMO',
};

export function rolesForDataset(session: AuthSession | null, datasetId: number | null): UserRole[] {
  return session?.roles.filter(({ role, dataset_id }) => (datasetId !== null && dataset_id === datasetId) ||
    (dataset_id === null && (role === 'super_admin' || role === 'qc_admin'))).map(({ role }) => role) ?? [];
}

export function hasDatasetPermission(session: AuthSession | null, datasetId: number | null,
  check: (role: UserRole) => boolean, requiresIdentity = false): boolean {
  if (session?.roles.some(({ role, dataset_id }) => role === 'super_admin' && dataset_id === null)) return true;
  if (requiresIdentity && session?.identity_mapping.status !== 'mapped') return false;
  return rolesForDataset(session, datasetId).some(check);
}

export function canAccessAnalysis(role: UserRole): boolean {
  return ['qa_lead', 'qc_admin', 'super_admin'].includes(role);
}

export function canAccessReview(role: UserRole): boolean {
  return ['reviewer', 'qa_lead', 'super_admin'].includes(role);
}

export function canAccessRework(role: UserRole): boolean {
  return ['annotator', 'reviewer', 'qa_lead', 'super_admin'].includes(role);
}

export function canAccessEscalations(role: UserRole): boolean {
  return ['qa_lead', 'super_admin'].includes(role);
}

export function canAccessReports(role: UserRole): boolean {
  return ['annotator', 'reviewer', 'qa_lead', 'qc_admin', 'super_admin', 'product_owner', 'data_model_owner'].includes(role);
}

export function canAccessConfiguration(role: UserRole): boolean {
  return ['qc_admin', 'super_admin', 'qa_lead'].includes(role);
}

// Tra cứu guideline: reviewer, qa_lead, qc_admin, super_admin (openapi.yaml guidelines_rules_list, rbac-matrix.html).
export function canAccessGuidelines(role: UserRole): boolean {
  return ['reviewer', 'qa_lead', 'qc_admin', 'super_admin'].includes(role);
}

// Calibration & Audit: rbac-matrix chưa có dòng riêng; theo cột "Calibration và Audit" của WorkflowPermissions.dc.html
// (Annotator, Reviewer, QA Lead, QC Admin, Super Admin). Product Owner và Data/Model Owner không có cột này.
// TODO(backend): bổ sung dòng Calibration/Audit vào rbac-matrix.html (cần change request); backend kiểm quyền và lọc dữ liệu
// theo vai trò (Annotator chỉ thấy phần "Tham gia" của chính mình, không thấy hiệu chỉnh của reviewer khác hay frame bẫy).
export function canAccessCalibration(role: UserRole): boolean {
  return ['annotator', 'reviewer', 'qa_lead', 'qc_admin', 'super_admin'].includes(role);
}

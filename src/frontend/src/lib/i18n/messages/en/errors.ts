import type vi from '../vi/errors';

// English dictionary: must define exactly the same keys as the Vietnamese file.
const en: Record<keyof typeof vi, string> = {
  'errors.code.VALIDATION_ERROR': 'The data is invalid. Please check it and try again.',
  'errors.code.INVALID_CREDENTIALS': 'The username or password is incorrect.',
  'errors.code.NOT_AUTHENTICATED': 'Your session has expired or you are not signed in. Please sign in again.',
  'errors.code.FORBIDDEN': 'You do not have permission to perform this action.',
  'errors.code.OUT_OF_SCOPE': 'The dataset is outside the scope you have been granted.',
  'errors.code.SELF_REVIEW_FORBIDDEN': 'You cannot review annotations you made yourself.',
  'errors.code.SAME_REQUESTER_APPROVER': 'The approver must be different from the requester, even when using another account.',
  'errors.code.IDENTITY_MAPPING_MISSING': 'Your account is not linked to CVAT. Please contact an administrator.',
  'errors.code.NOT_FOUND': 'The requested resource was not found. Please check the details and try again.',
  'errors.code.LEASE_CONFLICT': 'The frame lease has expired or belongs to someone else. Please reload.',
  'errors.code.INVALID_TRANSITION': 'This action is not possible in the current state. Please reload.',
  'errors.code.REVISION_UNCHANGED': 'The revision has not changed. Finish editing the annotation before trying again.',
  'errors.code.IDEMPOTENCY_KEY_REUSED': 'The request ID was already used with different content. Please reload and try again.',
  'errors.code.SCOPE_BUSY': 'This scope is being processed. Please wait and try again.',
  'errors.code.ISSUE_EXISTS': 'An issue already exists for this annotation and rule. Please check the existing issue.',
  'errors.code.BUSINESS_RULE_UNMET': 'The conditions for this action are not met. Please check the related requirements.',
  'errors.code.INSUFFICIENT_SAMPLE': 'There are not enough samples to evaluate. Add more samples and try again.',
  'errors.code.POLICY_NOT_CONFIGURED': 'The review policy has not been configured. Please contact an administrator.',
  'errors.code.POLICY_VERSION_MISMATCH': 'The policy version does not match. Please reload and try again.',
  'errors.csrf': "The session protection token is invalid or was replaced (for example by another application's cookie on the same host). Reload the page and try again.",
  'errors.network': 'Could not reach the server. Please try again.',
  'errors.fallback': 'The request could not be processed. Please try again.',
  'errors.server': 'The server encountered an error. Please try again later.',
  'errors.requestId': 'Request ID: {id}',
};

export default en;

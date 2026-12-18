import type { components } from './contract';
import { translate } from '@/lib/i18n/translate';
import type { MessageKey } from '@/lib/i18n/messages';

export type ErrorCode = components['schemas']['ErrorCode'];

// The contract is the source of codes. TypeScript rejects missing or extra entries.
const ERROR_CODE_KEYS = {
  VALIDATION_ERROR: 'errors.code.VALIDATION_ERROR',
  INVALID_CREDENTIALS: 'errors.code.INVALID_CREDENTIALS',
  NOT_AUTHENTICATED: 'errors.code.NOT_AUTHENTICATED',
  FORBIDDEN: 'errors.code.FORBIDDEN',
  OUT_OF_SCOPE: 'errors.code.OUT_OF_SCOPE',
  SELF_REVIEW_FORBIDDEN: 'errors.code.SELF_REVIEW_FORBIDDEN',
  SAME_REQUESTER_APPROVER: 'errors.code.SAME_REQUESTER_APPROVER',
  IDENTITY_MAPPING_MISSING: 'errors.code.IDENTITY_MAPPING_MISSING',
  NOT_FOUND: 'errors.code.NOT_FOUND',
  LEASE_CONFLICT: 'errors.code.LEASE_CONFLICT',
  INVALID_TRANSITION: 'errors.code.INVALID_TRANSITION',
  REVISION_UNCHANGED: 'errors.code.REVISION_UNCHANGED',
  IDEMPOTENCY_KEY_REUSED: 'errors.code.IDEMPOTENCY_KEY_REUSED',
  SCOPE_BUSY: 'errors.code.SCOPE_BUSY',
  ISSUE_EXISTS: 'errors.code.ISSUE_EXISTS',
  BUSINESS_RULE_UNMET: 'errors.code.BUSINESS_RULE_UNMET',
  INSUFFICIENT_SAMPLE: 'errors.code.INSUFFICIENT_SAMPLE',
  POLICY_NOT_CONFIGURED: 'errors.code.POLICY_NOT_CONFIGURED',
  POLICY_VERSION_MISMATCH: 'errors.code.POLICY_VERSION_MISMATCH',
} as const satisfies Record<ErrorCode, MessageKey>;

/** Message per contract error code, resolved in the active language on every read. */
export const ERROR_MESSAGES = Object.defineProperties({}, Object.fromEntries(
  Object.entries(ERROR_CODE_KEYS).map(([code, key]) => [code, { enumerable: true, get: () => translate(key) }]),
)) as Record<ErrorCode, string>;

export const csrfErrorMessage = () => translate('errors.csrf');
export const networkErrorMessage = () => translate('errors.network');
export const fallbackErrorMessage = () => translate('errors.fallback');
export const serverErrorMessage = () => translate('errors.server');

type ErrorDetail = Partial<Omit<components['schemas']['Error'], 'code'>> & { code?: string };

/** A response can come from a proxy or a newer server, outside the typed contract. */
export function readErrorDetail(value: unknown): ErrorDetail | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const body = value as Record<string, unknown>;
  return {
    code: typeof body.code === 'string' ? body.code : undefined,
    message: typeof body.message === 'string' ? body.message : undefined,
    request_id: typeof body.request_id === 'string' ? body.request_id : undefined,
    details: body.details && typeof body.details === 'object' && !Array.isArray(body.details)
      ? body.details as Record<string, unknown> : undefined,
  };
}

export function apiErrorMessage(status: number, code?: string, requestId?: string, reason?: string, serverMessage?: string): string {
  let message: string;
  if (status >= 500 && status < 600) {
    // Do not surface server diagnostics or mislabel a server failure as validation.
    message = serverErrorMessage();
    if (requestId?.trim()) message += ` ${translate('errors.requestId', { id: requestId.trim() })}`;
  } else if (code === 'FORBIDDEN' && reason === 'csrf') {
    message = csrfErrorMessage();
  } else if (code && Object.hasOwn(ERROR_MESSAGES, code)) {
    message = ERROR_MESSAGES[code as ErrorCode];
  } else if (!code && serverMessage?.trim()) {
    // No mapped code: keep the backend message as sent.
    message = serverMessage.trim();
  } else {
    switch (status) {
      case 0: message = networkErrorMessage(); break;
      case 400: message = ERROR_MESSAGES.VALIDATION_ERROR; break;
      case 401: message = ERROR_MESSAGES.NOT_AUTHENTICATED; break;
      case 403: message = ERROR_MESSAGES.FORBIDDEN; break;
      case 404: message = ERROR_MESSAGES.NOT_FOUND; break;
      case 409: message = ERROR_MESSAGES.INVALID_TRANSITION; break;
      case 422: message = ERROR_MESSAGES.BUSINESS_RULE_UNMET; break;
      default: message = fallbackErrorMessage();
    }
  }
  return message;
}

export class ApiRequestError extends Error {
  public detail?: ErrorDetail;
  public requestId?: string;

  constructor(public status: number, detail?: unknown, headers?: Headers) {
    const body = readErrorDetail(detail);
    const requestId = body?.request_id?.trim() || headers?.get('X-Request-ID')?.trim() || undefined;
    const reason = typeof body?.details?.reason === 'string' ? body.details.reason : undefined;
    super(apiErrorMessage(status, body?.code, requestId, reason, body?.message));
    this.name = 'ApiRequestError';
    this.detail = body;
    this.requestId = requestId;
  }
}

/** True when the server rejected the request for a missing or mismatched CSRF token. */
export function isCsrfError(error: unknown): boolean {
  return error instanceof ApiRequestError && error.status === 403 &&
    error.detail?.code === 'FORBIDDEN' && error.detail.details?.reason === 'csrf';
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiRequestError ? error.message : networkErrorMessage();
}

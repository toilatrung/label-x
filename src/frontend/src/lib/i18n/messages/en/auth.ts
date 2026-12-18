import type vi from '../vi/auth';

// English dictionary: must define exactly the same keys as the Vietnamese file.
const en: Record<keyof typeof vi, string> = {
  'auth.guard.loading': 'Loading session information...',
  'auth.guard.identityMissing': 'This account is not linked to CVAT. Please contact an administrator.',
  'auth.guard.noPermission': 'You do not have permission to open this feature in the selected dataset.',
  'auth.forbidden.title': '403 - Access denied',
  'auth.forbidden.defaultReason': 'You do not have enough permission to access this page.',
  'auth.forbidden.currentRole': 'Current role: ',
  'auth.forbidden.required': 'Required: ',
  'auth.forbidden.errorCode': 'Error code: ',
  'auth.forbidden.backHome': 'Back to Home',
  'auth.login.headline1': 'Annotation',
  'auth.login.headline2': 'Quality Control',
  'auth.login.headline3': 'Platform',
  'auth.login.title': 'Sign in',
  'auth.login.username': 'Email or username',
  'auth.login.password': 'Password',
  'auth.login.submit': 'Sign in',
  'auth.login.submitting': 'Signing in…',
};

export default en;

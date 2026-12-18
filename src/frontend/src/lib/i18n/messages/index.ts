import vi_reviewQueues from './vi/reviewQueues';
import en_reviewQueues from './en/reviewQueues';
import vi_reviewWorkspace from './vi/reviewWorkspace';
import en_reviewWorkspace from './en/reviewWorkspace';
import vi_common from './vi/common';
import en_common from './en/common';
import vi_layout from './vi/layout';
import en_layout from './en/layout';
import vi_auth from './vi/auth';
import en_auth from './en/auth';
import vi_overview from './vi/overview';
import en_overview from './en/overview';
import vi_analysis from './vi/analysis';
import en_analysis from './en/analysis';
import vi_review from './vi/review';
import en_review from './en/review';
import vi_escalations from './vi/escalations';
import en_escalations from './en/escalations';
import vi_calibration from './vi/calibration';
import en_calibration from './en/calibration';
import vi_reports from './vi/reports';
import en_reports from './en/reports';
import vi_configuration from './vi/configuration';
import en_configuration from './en/configuration';
import vi_swagger from './vi/swagger';
import en_swagger from './en/swagger';
import vi_errors from './vi/errors';
import en_errors from './en/errors';

export const vi = {
  ...vi_reviewQueues,
  ...vi_reviewWorkspace,
  ...vi_common,
  ...vi_layout,
  ...vi_auth,
  ...vi_overview,
  ...vi_analysis,
  ...vi_review,
  ...vi_escalations,
  ...vi_calibration,
  ...vi_reports,
  ...vi_configuration,
  ...vi_swagger,
  ...vi_errors,
} as const;

export type MessageKey = keyof typeof vi;

export const en: Record<MessageKey, string> = {
  ...en_reviewQueues,
  ...en_reviewWorkspace,
  ...en_common,
  ...en_layout,
  ...en_auth,
  ...en_overview,
  ...en_analysis,
  ...en_review,
  ...en_escalations,
  ...en_calibration,
  ...en_reports,
  ...en_configuration,
  ...en_swagger,
  ...en_errors,
};

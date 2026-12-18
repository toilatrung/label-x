'use client';

import React from 'react';
import { Icon } from '@/components/ui/Icon';
import { useT } from '@/lib/i18n';
import viCommon from '@/lib/i18n/messages/vi/common';

/** Default-language text of the notice, for tests and non-React code; the component itself follows the active language. */
export const NOT_CONNECTED_MESSAGE = viCommon['common.notConnected'];

/**
 * Cảnh báo vùng giao diện đã dựng theo thiết kế nhưng chưa có API (M-FE01).
 * Một cảnh báo cho mỗi vùng. Gỡ khi vùng đó đã nối API thật.
 */
export function NotConnectedNotice({ detail, className = '' }: { detail?: string; className?: string }) {
  const t = useT();
  return (
    <div className={`lx-notice lx-notice--warning ${className}`.trim()} role="status">
      <Icon name="alert" className="lx-notice__ico" />
      <span>{t('common.notConnected')}{detail ? `. ${detail}` : ''}</span>
    </div>
  );
}

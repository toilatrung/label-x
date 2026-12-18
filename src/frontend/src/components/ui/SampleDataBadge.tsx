'use client';

import React from 'react';
import { useT } from '@/lib/i18n';

/** Nhãn bắt buộc cạnh mọi số liệu lấy từ fixture thay vì API thật. */
export function SampleDataBadge() {
  const t = useT();
  return <span className="lx-badge">{t('common.sampleData')}</span>;
}

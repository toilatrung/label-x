import React from 'react';
import Link from 'next/link';
import { useT } from '@/lib/i18n';

/**
 * Trạng thái rỗng của Review Workspace khi route mở không có `frame_id`.
 * Workspace chỉ hiển thị dữ liệu thật từ `GET /api/frames/{id}/workspace/`; frame được nhận
 * qua hàng đợi Review Queues (lease), nên không dựng frame minh họa giả như thật ở đây.
 */
export function ReviewWorkspaceEmpty() {
  const t = useT();
  return (
    <div className="lx-card lx-card__body lx-ws__empty" data-testid="review-workspace-empty">
      <h2 className="lx-h2">{t('review.empty.title')}</h2>
      <p className="lx-muted">
        {t('review.empty.body')}
      </p>
      <p className="lx-mt-3">
        <Link href="/review" className="lx-btn lx-btn--primary">
          {t('review.empty.backToQueue')}
        </Link>
      </p>
    </div>
  );
}

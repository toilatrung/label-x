'use client';

import React from 'react';
import Link from 'next/link';
import type { UseInfiniteQueryResult, InfiniteData } from '@tanstack/react-query';
import { ApiRequestError, errorMessage } from '@/lib/api/errors';
import { shortRevision, snapshotCode } from '@/lib/format';
import type { DatasetRevisionPage } from '@/lib/snapshots/api';
import { useI18n } from '@/lib/i18n';

const CURRENT = 'current';

/** Lỗi tải API Quality Control Run thật; không thay bằng mock vì endpoint này đã có. */
export function SnapshotInUseExtra({ error }: { error?: string }) {
  const { t } = useI18n();
  return <div className="lx-callout" role="alert">{error || t('analysis.sample.runLoadFailed')}</div>;
}

/**
 * Revision lấy từ GET /api/datasets/{id}/revisions/ (DEC-022): Snapshot mới luôn khoá revision hiện tại của CVAT,
 * revision cũ chỉ để mở Snapshot đã khoá. Seed và cấu hình chọn khi tạo Quality Control Run.
 */
export function SnapshotRevisionFields({ dataset, revisions }: {
  dataset: React.ReactNode;
  revisions: UseInfiniteQueryResult<InfiniteData<DatasetRevisionPage>>;
}) {
  const { t, formatDateTime } = useI18n();
  const [picked, setPicked] = React.useState(CURRENT);
  const rows = revisions.data?.pages.flatMap(page => page.results) ?? [];
  const selected = rows.find(row => String(row.snapshot_id) === picked);
  return (
    <>
      <div className="lx-grid lx-grid--3">
        {dataset}
        <div className="lx-field">
          <label className="lx-label" htmlFor="snapshot-revision">{t('common.term.annotationRevision')}</label>
          <select id="snapshot-revision" className="lx-select" value={selected ? picked : CURRENT}
            onChange={event => setPicked(event.target.value)}>
            <option value={CURRENT}>{t('analysis.sample.currentRevision')}</option>
            {rows.map(row => <option key={row.snapshot_id} value={row.snapshot_id}>
              {shortRevision(row.revision)} · {snapshotCode(row.snapshot_id)} · {formatDateTime(row.created_at)}</option>)}
          </select>
          {selected
            ? <span className="lx-hint">{t('analysis.sample.lockedIn')} <Link href={`/analysis?snapshotId=${selected.snapshot_id}`}>{snapshotCode(selected.snapshot_id)}</Link>.</span>
            : <span className="lx-hint">{t('analysis.sample.alwaysCurrent')}</span>}
        </div>
        <div className="lx-field">
          <span className="lx-label">{t('analysis.sample.seedConfig')}</span>
          <span className="lx-muted">{t('analysis.sample.chooseAtRun')}</span>
          <span className="lx-hint">{t('analysis.sample.chooseAtStep')}</span>
        </div>
      </div>
      {revisions.isFetching && !revisions.isFetchingNextPage && <p role="status" className="lx-hint">{t('analysis.sample.loading')}</p>}
      {revisions.isError && <div className="lx-callout" role="alert">
        {revisions.error instanceof ApiRequestError && revisions.error.status === 502 ? `${t('analysis.sample.cvatError')} ` : ''}{errorMessage(revisions.error)}
        <button className="lx-btn" type="button" onClick={() => void revisions.refetch()}>{t('analysis.page.retry')}</button></div>}
      {revisions.hasNextPage && <button className="lx-btn" type="button" disabled={revisions.isFetchingNextPage}
        onClick={() => void revisions.fetchNextPage()}>{t('analysis.sample.loadMore')}</button>}
    </>
  );
}

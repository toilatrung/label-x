'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { ForbiddenView } from '@/components/auth/ForbiddenView';
import { useAuth } from '@/lib/auth/auth-context';
import { canAccessAnalysis, hasDatasetPermission } from '@/lib/auth/roles';
import { errorMessage } from '@/lib/api/errors';
import { shortRevision, snapshotCode } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { snapshotStatus, type Snapshot } from '@/lib/snapshots/api';
import { useDatasets, useLatestSnapshotRuns, useSnapshotHistory } from '@/lib/snapshots/queries';

const statusTone = (status: Snapshot['status']) => status === 'locked' ? 'success' : status === 'failed' ? 'danger' : 'info';
const frameTotal = (item: Snapshot) => item.jobs.some(job => job.frames.length) ? item.jobs.reduce((sum, job) => sum + job.frames.length, 0) : null;

export default function SnapshotHistoryPage() {
  const { t, locale, formatNumber: formatCount } = useI18n();
  const { session, isLoading, datasetId, setDatasetId } = useAuth();
  const router = useRouter();
  const canEnter = !!session?.roles.some(({ role }) => canAccessAnalysis(role));
  const canRead = hasDatasetPermission(session, datasetId, canAccessAnalysis);
  const datasets = useDatasets(canEnter ? session?.user.id : undefined);
  const items = datasets.data?.pages.flatMap(page => page.results) ?? [];
  const selectedDataset = items.find(item => item.id === datasetId);
  const history = useSnapshotHistory(session?.user.id, canRead ? datasetId : null);
  const snapshots = history.data?.pages.flatMap(page => page.results) ?? [];
  const runs = useLatestSnapshotRuns(session?.user.id, snapshots.map(item => item.id), canRead);
  React.useEffect(() => { if (!isLoading && !session) router.replace('/login'); }, [isLoading, session, router]);

  if (isLoading || !session) return <p role="status">{t('analysis.page.sessionLoading')}</p>;
  if (!canEnter) return <ForbiddenView requiredPermission="Quality Assurance Lead / Quality Control Admin / Super Admin" />;
  // Dataset và Snapshot đã có API: lỗi thì báo lỗi kèm "Thử lại", không thay bằng dữ liệu minh họa.
  const hint = t('analysis.snapshots.loaded', { n: snapshots.length });
  return <AppShell activeKey="analysis" showFlowNav={false} context={{
    datasetName: selectedDataset?.name,
    guidelineVersion: selectedDataset?.guideline_version ?? undefined,
    taxonomyVersion: selectedDataset?.taxonomy_version ?? undefined,
  }}
    pageHeader={<div className="lx-head"><div className="lx-head__text"><h1 className="lx-h1">{t('analysis.snapshots.title')}</h1>
      <p className="lx-lead">{t('analysis.snapshots.lead')}</p></div>
      <div className="lx-actions"><Link className="lx-btn" href="/analysis">{t('analysis.snapshots.back')}</Link></div></div>}>
    <section className="lx-card" aria-label={t('analysis.snapshots.all')}><div className="lx-card__head"><h2 className="lx-h2">{t('analysis.snapshots.all')}</h2>
      <span className="lx-hint">{hint}</span></div>
      <div className="lx-card__body lx-stack"><div className="lx-field">
        <label className="lx-label" htmlFor="history-dataset">{t('analysis.page.datasetField')}</label>
        <select id="history-dataset" className="lx-select" value={datasetId ?? ''}
          onChange={event => setDatasetId(event.target.value ? Number(event.target.value) : null)}>
          <option value="">{t('analysis.page.chooseDataset')}</option>
          {datasetId !== null && !selectedDataset && <option value={datasetId}>Dataset #{datasetId}</option>}
          {items.map(item => <option key={item.id} value={item.id}>{item.name} · {t('analysis.page.projectNo', { id: item.cvat_project_id })}</option>)}
        </select></div>
        {datasets.hasNextPage && <button className="lx-btn" type="button" disabled={datasets.isFetchingNextPage}
          onClick={() => void datasets.fetchNextPage()}>{t('analysis.page.loadMoreDatasets')}</button>}
        {datasets.isError && <div className="lx-callout" role="alert">{errorMessage(datasets.error)}
          <button className="lx-btn" type="button" onClick={() => void datasets.refetch()}>{t('analysis.page.retry')}</button></div>}
        {datasetId === null && <p className="lx-muted">{t('analysis.snapshots.pickDataset')}</p>}
        {datasetId !== null && !selectedDataset && datasets.isSuccess && (
          <div className="lx-callout" role="alert">{t('analysis.page.datasetMissing')}</div>
        )}
        {selectedDataset && !canRead && <div className="lx-callout" role="alert">{t('analysis.page.noDatasetAccess')}</div>}
        {history.isPending && canRead && <p role="status">{t('analysis.snapshots.loading')}</p>}
        {history.isError && <div className="lx-callout" role="alert">{errorMessage(history.error)}
          <button className="lx-btn" type="button" onClick={() => void history.refetch()}>{t('analysis.page.retry')}</button></div>}
        {history.isSuccess && !snapshots.length && <p className="lx-muted">{t('analysis.snapshots.empty')}</p>}
      </div>
      {!!snapshots.length && <div className="lx-scroll"><table className="lx-table lx-table--min-760"><thead><tr>
        <th>Snapshot</th><th>Dataset</th><th>{t('common.term.revision')}</th><th className="r">Frame</th><th>{t('layout.ctx.run')}</th><th>{t('analysis.snapshots.col.status')}</th>
      </tr></thead><tbody>
        {snapshots.map((item, index) => { const run = runs[index]; return <tr key={item.id}>
          <td className="lx-mono"><Link href={`/analysis?snapshotId=${item.id}`}>{snapshotCode(item.id)}</Link></td>
          <td>{selectedDataset?.name ?? `Dataset #${item.dataset_id}`}</td>
          <td className="lx-mono" title={item.revision_hash ?? undefined}>{shortRevision(item.revision_hash)}</td>
          <td className="r">{formatCount(frameTotal(item))}</td>
          <td className="lx-mono">{run?.data
            ? <Link href={`/analysis/history?run=${run.data.id}`}>Run #{run.data.id}</Link>
            : run?.isError ? <span className="lx-subtle" title={errorMessage(run.error)}>{t('analysis.snapshots.runFailed')}</span>
            : <span className="lx-subtle">{run?.isPending && canRead ? t('analysis.page.loading') : '—'}</span>}</td>
          <td><span className={`lx-badge lx-badge--${statusTone(item.status)}`}>{snapshotStatus(item.status, locale)}</span></td>
        </tr>; })}
      </tbody></table></div>}
      {history.hasNextPage && <div className="lx-card__foot"><button className="lx-btn" type="button"
        disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>
        {history.isFetchingNextPage ? t('analysis.page.loading') : t('analysis.snapshots.loadMore')}</button></div>}
    </section>
  </AppShell>;
}

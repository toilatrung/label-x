'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/layout/AppShell';
import { FlowNav } from '@/components/layout/FlowNav';
import { ForbiddenView } from '@/components/auth/ForbiddenView';
import { SnapshotDetail } from '@/components/snapshots/SnapshotDetail';
import { SnapshotForm } from '@/components/snapshots/SnapshotForm';
import { SnapshotInUseExtra, SnapshotRevisionFields } from '@/components/snapshots/SnapshotSample';
import { useAuth } from '@/lib/auth/auth-context';
import { canAccessAnalysis, hasDatasetPermission } from '@/lib/auth/roles';
import { errorMessage } from '@/lib/api/errors';
import { shortRevision, snapshotCode } from '@/lib/format';
import { translate, useI18n } from '@/lib/i18n';
import { useDatasetRevisions, useDatasets, useLatestSnapshotRun, usePublishedConfigs, useSnapshot, useSnapshotHistory, useTasks } from '@/lib/snapshots/queries';

function SnapshotWorkspace() {
  const { t, formatDateTime } = useI18n();
  const { session, isLoading, datasetId, setDatasetId } = useAuth();
  const router = useRouter();
  const search = useSearchParams();
  const rawId = search.get('snapshotId');
  const jobId = Number(search.get('jobId')) || null;
  const parsed = rawId && /^[1-9]\d*$/.test(rawId) ? Number(rawId) : null;
  const id = parsed && Number.isSafeInteger(parsed) ? parsed : null;
  const userId = session?.user.id;
  const [requestLocked, setRequestLocked] = React.useState(false);
  const canEnter = !!session?.roles.some(({ role }) => canAccessAnalysis(role));
  const canRead = hasDatasetPermission(session, datasetId, canAccessAnalysis);
  const canCreate = hasDatasetPermission(session, datasetId, role => role === 'qa_lead' || role === 'super_admin');
  const datasetQuery = useDatasets(canEnter ? userId : undefined);
  const allDatasets = datasetQuery.data?.pages.flatMap(page => page.results) ?? [];
  const selectedDataset = allDatasets.find(item => item.id === datasetId);
  const detail = useSnapshot(canEnter ? userId : undefined, id);
  const taskQuery = useTasks(userId, datasetId, canRead && !!selectedDataset && !id);
  const recent = useSnapshotHistory(userId, canRead ? datasetId : null);
  const recentLocked = recent.data?.pages
    .flatMap(page => page.results)
    .find(item => item.dataset_id === datasetId && item.status === 'locked');

  const inUseRunQuery = useLatestSnapshotRun(userId, recentLocked?.id ?? null, canRead && !id);
  const revisions = useDatasetRevisions(userId, datasetId, canRead && !!selectedDataset && !id);
  const publishedConfigs = usePublishedConfigs(userId, canRead && !id);
  const inUseRun = inUseRunQuery.data ?? undefined;
  const inUseConfig = inUseRun ? publishedConfigs.data?.results.find(config => config.id === inUseRun.config_version_id) : undefined;

  const [paginationError, setPaginationError] = React.useState<string | null>(null);
  const visitedCursorsRef = React.useRef<Set<string>>(new Set());
  const prevDatasetIdRef = React.useRef<number | null>(datasetId);

  React.useEffect(() => {
    if (prevDatasetIdRef.current !== datasetId) {
      prevDatasetIdRef.current = datasetId;
      visitedCursorsRef.current.clear();
      setPaginationError(null);
    }
  }, [datasetId]);

  // R-1 / F-2: Auto-fetch next pages of snapshot history until locked snapshot is found or all pages exhausted
  React.useEffect(() => {
    if (
      !canRead ||
      datasetId === null ||
      recentLocked ||
      recent.isError ||
      recent.isFetchingNextPage ||
      !recent.hasNextPage ||
      paginationError
    ) {
      return;
    }
    const pages = recent.data?.pages;
    if (!pages || pages.length === 0) return;
    const lastPage = pages[pages.length - 1];
    const nextCursor = lastPage?.next;
    if (!nextCursor) return;

    if (visitedCursorsRef.current.has(nextCursor)) {
      setPaginationError(translate('analysis.page.cursorLoop'));
      return;
    }
    visitedCursorsRef.current.add(nextCursor);
    void recent.fetchNextPage();
  }, [
    canRead,
    datasetId,
    recentLocked,
    recent.isError,
    recent.isFetchingNextPage,
    recent.hasNextPage,
    recent.data?.pages,
    paginationError,
    recent,
  ]);

  React.useEffect(() => { if (!isLoading && !session) router.replace('/login'); }, [isLoading, session, router]);

  const item = detail.data && hasDatasetPermission(session, detail.data.dataset_id, canAccessAnalysis) ? detail.data : null;

  // F-1: Resolve dataset context from Snapshot detail when deep-linked
  const snapshotDataset = allDatasets.find(d => d.id === item?.dataset_id);

  // If viewing a snapshot whose dataset is on a subsequent page, load next pages to resolve name
  React.useEffect(() => {
    if (item && !snapshotDataset && datasetQuery.hasNextPage && !datasetQuery.isFetchingNextPage) {
      void datasetQuery.fetchNextPage();
    }
  }, [item, snapshotDataset, datasetQuery.hasNextPage, datasetQuery.isFetchingNextPage, datasetQuery]);

  // Dataset đã có API: lỗi hoặc rỗng thì báo đúng như vậy, không thay bằng dữ liệu minh họa.
  const displayDatasetName = item ? snapshotDataset?.name : selectedDataset?.name;
  const displayGuideline = item ? (item.guideline_version ?? snapshotDataset?.guideline_version ?? undefined)
    : (selectedDataset?.guideline_version ?? undefined);
  const displayTaxonomy = item ? (item.taxonomy_version ?? snapshotDataset?.taxonomy_version ?? undefined)
    : (selectedDataset?.taxonomy_version ?? undefined);

  if (isLoading || !session) return <p role="status">{t('analysis.page.sessionLoading')}</p>;
  if (!canEnter) return <ForbiddenView requiredPermission="Quality Assurance Lead / Quality Control Admin / Super Admin" />;

  const isSearchingLocked =
    !recentLocked &&
    !paginationError &&
    !recent.isError &&
    (recent.isPending || recent.isFetchingNextPage || recent.hasNextPage);

  return <AppShell activeKey="analysis" flowStep={1} showFlowNav={false}
    context={{
      datasetName: displayDatasetName,
      datasetIdOverride: item?.dataset_id,
      snapshotName: item ? `${snapshotCode(item.id)} · ${item.status}` : undefined,
      snapshotRevision: item?.revision_hash ? shortRevision(item.revision_hash) : undefined,
      isReadOnly: item?.status === 'locked',
      guidelineVersion: displayGuideline,
      taxonomyVersion: displayTaxonomy,
    }}
    pageHeader={<div className="lx-head"><div className="lx-head__text"><h1 className="lx-h1">Snapshot</h1>
      <p className="lx-lead">{t('analysis.page.lead')}</p></div>
      {id ? <div className="lx-actions"><Link className="lx-btn" href="/analysis">{t('analysis.page.createNew')}</Link></div> : null}</div>}>
    {rawId && !id && <div className="lx-callout" role="alert">{t('analysis.page.invalidId')}</div>}
    {id ? <>
      <FlowNav flow="analysis" currentStep={1} variant="tabs" />
      {detail.isPending && <p role="status">{t('analysis.page.snapshotLoading', { id })}</p>}
      {detail.isError && <div className="lx-callout" role="alert">{errorMessage(detail.error)}
        <button className="lx-btn" type="button" onClick={() => void detail.refetch()}>{t('analysis.page.retry')}</button></div>}
      {detail.isSuccess && !item && <div className="lx-callout" role="alert">{t('analysis.page.noSnapshotAccess')}</div>}
      {item && <SnapshotDetail item={item} />}
    </> : <div className="lx-cols">
      <section className="lx-card lx-main" aria-label={t('analysis.page.createNew')}>
        <FlowNav flow="analysis" currentStep={1} variant="tabs" inCard />
        <div className="lx-card__head"><h2 className="lx-h2">{t('analysis.page.createNew')}</h2></div>
        <div className="lx-card__body lx-stack">
          <SnapshotRevisionFields revisions={revisions} dataset={
            <div className="lx-field"><label className="lx-label" htmlFor="snapshot-dataset">{t('analysis.page.datasetField')}</label>
              <select id="snapshot-dataset" className="lx-select" value={datasetId ?? ''} disabled={requestLocked}
                onChange={event => setDatasetId(event.target.value ? Number(event.target.value) : null)}>
                <option value="">{t('analysis.page.chooseDataset')}</option>
                {datasetId !== null && !selectedDataset && <option value={datasetId}>Dataset #{datasetId}</option>}
                {allDatasets.map(dataset => <option key={dataset.id} value={dataset.id}>
                  {dataset.name} · {t('analysis.page.projectNo', { id: dataset.cvat_project_id })}</option>)}
              </select></div>} />
          {datasetQuery.isPending && <p role="status">{t('analysis.page.datasetsLoading')}</p>}
          {datasetQuery.isError && <div className="lx-callout" role="alert">{errorMessage(datasetQuery.error)}
            <button className="lx-btn" type="button" onClick={() => void datasetQuery.refetch()}>{t('analysis.page.retry')}</button></div>}
          {datasetQuery.hasNextPage && <button className="lx-btn" type="button" disabled={datasetQuery.isFetchingNextPage}
            onClick={() => void datasetQuery.fetchNextPage()}>{t('analysis.page.loadMoreDatasets')}</button>}
          {datasetId === null && <p className="lx-muted">{t('analysis.page.pickDataset')}</p>}
          {datasetId !== null && !selectedDataset && datasetQuery.isSuccess && (
            <div className="lx-callout" role="alert">{t('analysis.page.datasetMissing')}</div>
          )}
          {selectedDataset && !canRead && <div className="lx-callout" role="alert">{t('analysis.page.noDatasetAccess')}</div>}
          {selectedDataset && canRead && <>
            {taskQuery.isPending && <p role="status">{t('analysis.page.tasksLoading')}</p>}
            {taskQuery.isError && <div className="lx-callout" role="alert">{errorMessage(taskQuery.error)}
              <button className="lx-btn" type="button" onClick={() => void taskQuery.refetch()}>{t('analysis.page.retry')}</button></div>}
            {taskQuery.data && <SnapshotForm key={`${session.user.id}:${datasetId}:${jobId}`} datasetId={datasetId!}
              tasks={taskQuery.data} canCreate={canCreate} initialJobId={jobId} onRequestLockChange={setRequestLocked} />}
          </>}
        </div>
      </section>
      <section className="lx-card lx-side" aria-label={t('analysis.page.inUse')}><div className="lx-card__head"><h2 className="lx-h2">{t('analysis.page.inUse')}</h2>
        {recentLocked && <span className="lx-badge lx-badge--success">{t('analysis.page.locked')}</span>}</div>
        <div className="lx-card__body">{recent.isError && !recentLocked ? <div className="lx-callout" role="alert">{errorMessage(recent.error)}
          <button className="lx-btn" type="button" onClick={() => void recent.refetch()}>{t('analysis.page.retry')}</button></div>
        : paginationError ? <div className="lx-callout" role="alert">{paginationError}</div>
        : recentLocked ? <div className="lx-stack"><dl className="lx-kv">
          <dt>{t('analysis.page.kv.code')}</dt><dd className="lx-mono"><Link href={`/analysis?snapshotId=${recentLocked.id}`}>{snapshotCode(recentLocked.id)}</Link></dd>
          <dt>{t('common.term.annotationRevision')}</dt><dd className="lx-mono" title={recentLocked.revision_hash ?? undefined}>{shortRevision(recentLocked.revision_hash)}</dd>
          <dt>Taxonomy</dt><dd>{recentLocked.taxonomy_version || '—'}</dd>
          <dt>Guideline</dt><dd>{recentLocked.guideline_version || '—'}</dd>
          <dt>{t('analysis.page.kv.createdBy')}</dt><dd>{t('analysis.page.userNo', { id: recentLocked.created_by })} · {formatDateTime(recentLocked.created_at)}</dd>
        </dl>
          {inUseRunQuery.isError ? <SnapshotInUseExtra error={errorMessage(inUseRunQuery.error)} /> : <dl className="lx-kv lx-stack--divider" aria-label={t('analysis.page.latestRunAria')}>
            <dt>{t('analysis.page.kv.model')}</dt><dd>{inUseRunQuery.isPending ? t('analysis.page.loading') : inUseRun?.model_artifact ? `${inUseRun.model_artifact.name} ${inUseRun.model_artifact.version}` : '—'}</dd>
            <dt>{t('analysis.page.kv.config')}</dt><dd>{inUseRunQuery.isPending ? t('analysis.page.loading') : inUseRun ? (inUseConfig?.name ?? t('analysis.page.versionNo', { id: inUseRun.config_version_id })) : '—'}</dd>
            <dt>{t('analysis.page.kv.seed')}</dt><dd className="lx-mono">{inUseRunQuery.isPending ? t('analysis.page.loading') : inUseRun ? inUseRun.seed : '—'}</dd>
          </dl>}
          {inUseRunQuery.isSuccess && !inUseRun && <p className="lx-muted lx-text-13">{t('analysis.page.noRunYet')}</p>}
        </div> : isSearchingLocked && datasetId ? (
          <p className="lx-muted" role="status">{t('analysis.page.loading')}</p>
        ) : (
          <p className="lx-muted">{datasetId === null ? t('analysis.page.pickDataset') : t('analysis.page.noLocked')}</p>
        )}</div>
      </section>
    </div>}
  </AppShell>;
}

function OpeningFallback() {
  return <p role="status">{useI18n().t('analysis.page.opening')}</p>;
}

export default function AnalysisPage() {
  return <Suspense fallback={<OpeningFallback />}><SnapshotWorkspace /></Suspense>;
}

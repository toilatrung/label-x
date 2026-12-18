'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '@/components/layout/AppShell';
import { FlowNav } from '@/components/layout/FlowNav';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { useAuth } from '@/lib/auth/auth-context';
import { canAccessAnalysis, hasDatasetPermission } from '@/lib/auth/roles';
import { errorMessage } from '@/lib/api/errors';
import { ApiRequestError } from '@/lib/api/client';
import { DatasetPicker } from '@/lib/execution/DatasetPicker';
import { createRun, cursorFrom, listConfigs, listSnapshots, type ConfigVersion, type RunCreate } from '@/lib/execution/api';
import { EngineThresholdsTable } from '@/components/execution/EngineThresholdsTable';
import { ConfigVersionModal } from '@/components/execution/ConfigVersionModal';
import { GroundTruthUpload } from '@/components/execution/GroundTruthUpload';
import { currentGroundTruth } from '@/lib/execution/api';
import { shortRevision, snapshotCode } from '@/lib/format';
import { useI18n } from '@/lib/i18n';

const ENGINES = ['schema', 'geometry', 'duplicate', 'detector', 'metric', 'vlm'] as const;

function ConfigContent() {
  const { t, formatNumber: formatCount } = useI18n();
  const { session, datasetId } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const canConfigure = session?.roles.some(({ role }) => role === 'qc_admin' || role === 'super_admin') ?? false;
  const [configOpen, setConfigOpen] = useState(false);
  const canCreate = hasDatasetPermission(session, datasetId, (role) => role === 'qa_lead' || role === 'super_admin');
  const [snapshotCursor, setSnapshotCursor] = useState<string | null>(null);
  const [configCursor, setConfigCursor] = useState<string | null>(null);
  const [snapshotId, setSnapshotId] = useState<number | null>(null);
  const [configId, setConfigId] = useState<number | null>(null);
  const [selectedConfigRecord, setSelectedConfigRecord] = useState<ConfigVersion | null>(null);
  const [seed, setSeed] = useState(42);
  const [pending, setPending] = useState<{ body: RunCreate; key: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [groundTruthImportPending, setGroundTruthImportPending] = useState(false);
  const snapshots = useQuery({ queryKey: ['analysis-snapshots', session?.user.id, datasetId, snapshotCursor], queryFn: ({ signal }) => listSnapshots(datasetId!, snapshotCursor, signal), enabled: datasetId !== null, retry: false });
  const configs = useQuery({ queryKey: ['analysis-configs', session?.user.id, configCursor], queryFn: ({ signal }) => listConfigs(configCursor, signal), enabled: !!session, retry: false });
  const groundTruth = useQuery({ queryKey: ['ground-truth', session?.user.id, datasetId], queryFn: ({ signal }) => currentGroundTruth(datasetId!, signal), enabled: canCreate && datasetId !== null, retry: false, refetchInterval: 5000 });
  const locked = snapshots.data?.results.filter((s) => s.status === 'locked') ?? [];
  const activeConfig = selectedConfigRecord?.id === configId
    ? selectedConfigRecord
    : (configs.data?.results.find((c) => c.id === configId) ?? null);
  const selectedConfig = activeConfig;
  const selectedSnapshot = locked.find((s) => s.id === snapshotId);
  const rawEngines = (activeConfig?.engines ?? {}) as Record<string, unknown>;
  const enabledEngineCount = ENGINES.filter((engine) => {
    const value = rawEngines[engine];
    return typeof value === 'object' && value !== null && (value as Record<string, unknown>).enabled === true;
  }).length;
  const frameCount = selectedSnapshot?.jobs?.reduce((total, job) => total + (job.frames?.length ?? 0), 0) ?? 0;
  const metricConfig = rawEngines.metric as { enabled?: boolean } | undefined;
  const metricEnabled = metricConfig?.enabled === true;
  const detectorEnabled = (rawEngines.detector as { enabled?: boolean } | undefined)?.enabled === true;
  const detectorModelReady = !(detectorEnabled || metricEnabled) || (typeof activeConfig?.models?.name === 'string' &&
    !!activeConfig.models.name && typeof activeConfig.models.version === 'string' && !!activeConfig.models.version);
  const gt = groundTruth.data;
  const groundTruthReady = !metricEnabled || (!groundTruthImportPending && !groundTruth.isPending && !groundTruth.isError && !!gt &&
    !gt.deleted_at && gt.reference.status === 'locked');
  const taskCount = selectedSnapshot?.jobs ? new Set(selectedSnapshot.jobs.map((job) => job.cvat_task_id)).size : 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canCreate || !snapshotId || !configId || submitting) return;
    if (!groundTruthReady) return;
    if (!detectorModelReady) return;
    const body = { snapshot_id: snapshotId, config_version_id: configId, seed,
      ...(metricEnabled && gt ? { metric_reference_id: gt.reference.id } : {}) };
    const request = pending && JSON.stringify(pending.body) === JSON.stringify(body) ? pending : { body, key: crypto.randomUUID() };
    setPending(request);
    setSubmitError(null);
    setSubmitting(true);
    try {
      const run = await createRun(request.body, request.key);
      setPending(null);
      router.push(`/analysis/history?run=${run.id}`);
    } catch (err) {
      setSubmitError(errorMessage(err));
      // Keep the idempotency key if the server may have accepted the request.
      if (err instanceof ApiRequestError && err.status < 500 && err.status !== 0) setPending(null);
    } finally { setSubmitting(false); }
  }

  async function onConfigPublished(published: ConfigVersion) {
    setConfigCursor(null);
    await queryClient.invalidateQueries({ queryKey: ['analysis-configs', session?.user.id] });
    setConfigId(published.id);
    setSelectedConfigRecord(published);
    setPending(null);
  }

  return <AppShell activeKey="analysis" flowStep={2} showFlowNav={false} pageHeader={<div className="lx-head"><div className="lx-head__text"><h1 className="lx-h1">{t('layout.flow.analysis.config')}</h1><p className="lx-lead">{t('analysis.config.lead')}</p></div>{canConfigure && <button type="button" className="lx-btn lx-btn--primary" onClick={() => setConfigOpen(true)}>{t('analysis.config.createVersion')}</button>}</div>}>
    <form onSubmit={submit} className="lx-cols">
      <div className="lx-main lx-stack">
        <div className="lx-execution-config">
          <EngineThresholdsTable
            config={activeConfig}
            layout="analysis"
            topSlot={<FlowNav flow="analysis" currentStep={2} variant="tabs" inCard />}
            isLoading={configs.isPending}
            error={configs.isError ? errorMessage(configs.error) : null}
            emptyTitle={configs.data?.results.length === 0 ? t('analysis.config.emptyNoneTitle') : t('analysis.config.emptyUnselectedTitle')}
            emptyDescription={configs.data?.results.length === 0
              ? t('analysis.config.emptyNoneDesc')
              : t('analysis.config.emptyUnselectedDesc')}
          />
          {activeConfig && <details className="lx-card lx-card__body"><summary>{t('analysis.config.jsonSummary')}</summary>
            <pre className="lx-code" aria-label={t('analysis.config.jsonLabel')}>{JSON.stringify({ thresholds: activeConfig.thresholds, models: activeConfig.models }, null, 2)}</pre></details>}
        </div>
        <section className="lx-card" aria-label={t('analysis.config.sampling')}>
          <header className="lx-card__head"><h2 className="lx-h2">{t('analysis.config.sampling')}</h2><div className="lx-row"><Link className="lx-link lx-text-13" href="/calibration/audit-sampling">{t('analysis.config.samplingDetails')}</Link></div></header>
          {/* TODO(backend): add typed sampling policy fields to ConfigVersion instead of illustrative disabled controls. */}
          <div className="lx-card__body lx-stack">
            <div className="lx-grid lx-grid--3">
              <div className="lx-field"><label className="lx-label" htmlFor="random-sample">{t('analysis.config.randomSample')}</label><input className="lx-input" id="random-sample" value="100" disabled /><span className="lx-hint">{t('analysis.config.randomHint')}</span></div>
              <div className="lx-field"><label className="lx-label" htmlFor="risk-sample">{t('analysis.config.riskSample')}</label><input className="lx-input" id="risk-sample" value="100" disabled /><span className="lx-hint">{t('analysis.config.riskHint')}</span></div>
              <div className="lx-field"><label className="lx-label" htmlFor="risk-criteria">{t('analysis.config.riskCriteria')}</label><select className="lx-select" id="risk-criteria" disabled><option>{t('analysis.config.riskCriteriaValue')}</option></select></div>
            </div>
          </div>
        </section>
      </div>
      <aside className="lx-card lx-side">
        <header className="lx-card__head"><h2 className="lx-h2">{t('analysis.config.ready')}</h2></header>
        <div className="lx-card__body lx-stack">
          <DatasetPicker onChange={() => { setSnapshotCursor(null); setSnapshotId(null); setPending(null); }} />
          <div className="lx-field"><label className="lx-label" htmlFor="analysis-snapshot">{t('analysis.config.lockedSnapshot')}</label><select className="lx-select" id="analysis-snapshot" value={snapshotId ?? ''} onChange={(e) => { setSnapshotId(e.target.value ? Number(e.target.value) : null); setPending(null); }} disabled={!datasetId || snapshots.isPending}>
            <option value="">{t('analysis.config.chooseSnapshot')}</option>{locked.map((s) => <option key={s.id} value={s.id}>{snapshotCode(s.id)} · {shortRevision(s.revision_hash)}</option>)}
          </select></div>
          <div className="lx-field"><label className="lx-label" htmlFor="analysis-config">{t('analysis.config.version')}</label><select className="lx-select" id="analysis-config" value={configId ?? ''} onChange={(e) => { const nextId = e.target.value ? Number(e.target.value) : null; setConfigId(nextId); setSelectedConfigRecord(configs.data?.results.find((c) => c.id === nextId) ?? (selectedConfigRecord?.id === nextId ? selectedConfigRecord : null)); setPending(null); }} disabled={configs.isPending}>
            <option value="">{t('analysis.config.choosePublished')}</option>
            {selectedConfigRecord && !configs.data?.results.some((c) => c.id === selectedConfigRecord.id) && <option value={selectedConfigRecord.id}>{selectedConfigRecord.name} · v{selectedConfigRecord.id} ({t('analysis.config.selectedSuffix')})</option>}
            {configs.data?.results.map((c) => <option key={c.id} value={c.id}>{c.name} · v{c.id}</option>)}
          </select></div>
          {(snapshots.isError || configs.isError) && <div className="lx-callout" role="alert">{snapshots.isError ? errorMessage(snapshots.error) : errorMessage(configs.error)}</div>}
          {datasetId && snapshots.data && locked.length === 0 && <p className="lx-muted lx-text-13">{t('analysis.config.noLocked')}</p>}
          {configs.data?.results.length === 0 && <div className="lx-callout lx-callout--neutral" role="status">{t('analysis.config.noPublished')}</div>}
          {(snapshots.data?.next || configs.data?.next) && <div className="lx-actions">{snapshots.data?.next && <button type="button" className="lx-btn lx-btn--sm" onClick={() => setSnapshotCursor(cursorFrom(snapshots.data?.next))}>{t('analysis.config.nextSnapshots')}</button>}{configs.data?.next && <button type="button" className="lx-btn lx-btn--sm" onClick={() => setConfigCursor(cursorFrom(configs.data?.next))}>{t('analysis.config.nextVersions')}</button>}</div>}
          <dl className="lx-kv">
            <dt>Snapshot</dt><dd className="lx-mono">{selectedSnapshot ? `${snapshotCode(selectedSnapshot.id)} · ${shortRevision(selectedSnapshot.revision_hash)}` : '—'}</dd>
            <dt>{t('analysis.config.kv.scope')}</dt><dd>{selectedSnapshot ? t('analysis.config.scopeValue', { tasks: taskCount, jobs: selectedSnapshot.jobs?.length ?? 0, frames: formatCount(frameCount) }) : '—'}</dd>
            <dt>Engine</dt><dd>{activeConfig ? t('analysis.config.enginesOnOff', { on: enabledEngineCount, off: ENGINES.length - enabledEngineCount }) : '—'}</dd>
            <dt>{t('analysis.config.kv.eta')}</dt><dd>—</dd>
          </dl>
          <div className="lx-field"><label className="lx-label" htmlFor="analysis-seed">Seed</label><input className="lx-input" id="analysis-seed" type="number" value={seed} onChange={(e) => { setSeed(Number(e.target.value)); setPending(null); }} /></div>
          {canCreate && <GroundTruthUpload key={`${datasetId}-${snapshotId}`} datasetId={datasetId} snapshotId={snapshotId}
            userId={session!.user.id} enabled={canCreate} busy={submitting}
            isSuperAdmin={session?.roles.some(({ role, dataset_id }) => role === 'super_admin' && dataset_id === null)}
            onImportPendingChange={setGroundTruthImportPending} />}
          {activeConfig && enabledEngineCount < ENGINES.length && <div className="lx-callout lx-callout--warning"><span className="lx-callout__text">{t('analysis.config.enginesOff', { n: ENGINES.length - enabledEngineCount })}</span></div>}
          {metricEnabled && !groundTruthReady && <p className="lx-callout lx-callout--warning" role="alert">{groundTruthImportPending ? t('analysis.config.gtPending') : t('analysis.config.gtRequired')}</p>}
          {!detectorModelReady && <div className="lx-callout lx-callout--warning" role="alert">{t('analysis.config.noModel', { engine: metricEnabled ? 'Metric' : 'Detector' })}</div>}
          <ol className="lx-muted lx-text-13"><li>{t('analysis.config.step1')}</li><li>{t('analysis.config.step2')}</li><li>{t('analysis.config.step3')}</li></ol>
          {!canCreate && <p className="lx-muted">{t('analysis.config.viewOnly')}</p>}
          {submitError && <p role="alert" className="lx-callout">{submitError}</p>}
          <button type="submit" className="lx-btn lx-btn--primary lx-btn--block" disabled={!canCreate || !selectedSnapshot || !selectedConfig || !groundTruthReady || !detectorModelReady || submitting}>{submitting ? t('analysis.config.running') : t('analysis.config.run')}</button>
        </div>
      </aside>
    </form>
    {configOpen && <ConfigVersionModal initialConfig={activeConfig} onClose={() => setConfigOpen(false)} onPublished={onConfigPublished} />}
  </AppShell>;
}

export default function AnalysisConfigPage() {
  const { t } = useI18n();
  return <AuthGuard permissionCheck={canAccessAnalysis} requiredPermissionName={t('analysis.config.permissionName')}><ConfigContent /></AuthGuard>;
}

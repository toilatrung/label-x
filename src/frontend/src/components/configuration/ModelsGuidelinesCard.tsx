'use client';

import React, { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth/auth-context';
import { canAccessConfiguration } from '@/lib/auth/roles';
import { useI18n, type MessageKey } from '@/lib/i18n';
import { ConfigTabs, EditIconButton } from './ConfigTabs';
import { VlmSettingsModal } from './VlmSettingsModal';
import { getVlmSettings, type VlmSettings } from '@/lib/configuration/vlm-api';
import { errorMessage } from '@/lib/api/errors';
import { GpuWorkerPanel } from './GpuWorkerPanel';
import { DetectorSettingsModal } from './DetectorSettingsModal';
import { listDetectorArtifacts, type RegisteredDetector } from '@/lib/execution/api';

type TabKey = 'models' | 'guideline' | 'worker';

const TABS: { key: TabKey; label: MessageKey }[] = [
  { key: 'models', label: 'configuration.models.tab.models' },
  { key: 'guideline', label: 'configuration.models.tab.guideline' },
];

// Dữ liệu minh họa lấy từ docs/design/screens/ModelsGuidelines.dc.html. Chỉ giữ KEY dịch ở mức module.
const MODELS: { name: MessageKey | string; nameIsKey: boolean; role: MessageKey; version: string | null; mapping: MessageKey | null; confidence: string | null; status: MessageKey; badge: string; kind?: 'detector' | 'vlm' }[] = [
  { name: 'Detector', nameIsKey: false, role: 'configuration.models.detector.role', version: null, mapping: null, confidence: null, status: 'configuration.models.status.unconfigured', badge: 'lx-badge', kind: 'detector' },
  { name: 'Classifier', nameIsKey: false, role: 'configuration.models.classifier.role', version: 'v1.8', mapping: 'configuration.models.classifier.mapping', confidence: '0.70', status: 'configuration.models.status.inUse', badge: 'lx-badge lx-badge--success' },
  { name: 'configuration.models.vlm.name', nameIsKey: true, role: 'configuration.models.vlm.role', version: null, mapping: 'configuration.models.vlm.mapping', confidence: null, status: 'configuration.models.status.byQcConfig', badge: 'lx-badge', kind: 'vlm' },
];

/**
 * ModelsGuidelines: hai tab cũ (Mô hình, Guideline); tab GPU Worker dùng API thật cho admin toàn hệ thống.
 * TODO(backend): GET /api/models/ (bảng Mô hình), PATCH /api/models/{id}/ (chỉnh mô hình),
 */
export function ModelsGuidelinesCard({ guidelineExtra }: {
  /** Thư viện Guideline và tra cứu rule ở tab Phiên bản guideline. */
  guidelineExtra?: React.ReactNode;
} = {}) {
  const { t, formatNumber } = useI18n();
  const { hasPermission, session } = useAuth();
  const canManageWorker = session?.roles.some(grant => grant.dataset_id === null &&
    (grant.role === 'super_admin' || grant.role === 'qc_admin')) ?? false;
  const canWrite = hasPermission(canAccessConfiguration);
  const canConfigureVlm = hasPermission(role => ['qc_admin', 'super_admin'].includes(role));
  const canReadVlm = hasPermission(role => ['qa_lead', 'qc_admin', 'super_admin'].includes(role));
  const [tab, setTab] = useState<TabKey>('models');
  const [editingVlm, setEditingVlm] = useState(false);
  const [editingDetector, setEditingDetector] = useState(false);
  const [detectorModel, setDetectorModel] = useState<RegisteredDetector | undefined>();
  const [detectorArtifacts, setDetectorArtifacts] = useState<RegisteredDetector[]>([]);
  const [detectorError, setDetectorError] = useState<string | null>(null);
  const [detectorLoading, setDetectorLoading] = useState(true);
  const [vlmSettings, setVlmSettings] = useState<VlmSettings | null>(null);
  const [vlmError, setVlmError] = useState<string | null>(null);

  function acceptVlm(value: VlmSettings) {
    setVlmSettings(current => current && current.revision > value.revision ? current : value);
    setVlmError(null);
  }

  useEffect(() => {
    if (tab !== 'models' || !canReadVlm) return;
    const controller = new AbortController();
    getVlmSettings(controller.signal).then(value => {
      if (!controller.signal.aborted) acceptVlm(value);
    }).catch(error => { if (!controller.signal.aborted) setVlmError(errorMessage(error)); });
    return () => controller.abort();
  }, [canReadVlm, tab]);

  useEffect(() => {
    if (tab !== 'models' || !canReadVlm) return;
    const controller = new AbortController();
    listDetectorArtifacts(controller.signal).then(artifacts => {
      if (controller.signal.aborted) return;
      setDetectorArtifacts(artifacts); setDetectorError(null);
    }).catch(error => { if (!controller.signal.aborted) setDetectorError(errorMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setDetectorLoading(false); });
    return () => controller.abort();
  }, [canReadVlm, tab]);

  const selectedDetector = detectorModel ?? detectorArtifacts[0];
  return (
    <>
    <section className="lx-card" aria-label={t('configuration.models.aria')}>
      <ConfigTabs tabs={[...TABS.map(item => ({ key: item.key, label: t(item.label) })), ...(canManageWorker ? [{ key: 'worker' as const, label: 'GPU Worker' }] : [])]} current={tab} onPick={next => { if (next === 'models' && next !== tab) setDetectorLoading(true); setTab(next); }} label={t('configuration.models.aria')} />
      {tab === 'worker' && canManageWorker && <GpuWorkerPanel />}
      {tab === 'models' && (
        <>
          <div className="lx-scroll">
            <table className="lx-table lx-table--min-760">
              <thead><tr>
                <th>{t('configuration.models.col.model')}</th><th>{t('configuration.models.col.role')}</th><th>{t('configuration.models.col.version')}</th><th>{t('configuration.models.col.mapping')}</th><th className="r">{t('configuration.models.col.confidence')}</th><th>{t('configuration.models.col.status')}</th><th></th>
              </tr></thead>
              <tbody>
                {MODELS.map(model => (
                  <tr key={model.name}>
                    <td className="lx-cell__main">{model.nameIsKey ? t(model.name as MessageKey) : model.name}</td>
                    <td className="lx-muted">{t(model.role)}</td>
                    <td className="lx-mono">{model.kind === 'detector' ? selectedDetector?.version ?? '—' : model.kind === 'vlm' ? vlmSettings?.model ?? '—' : model.version}</td>
                    <td className="lx-muted">{model.kind === 'detector' ? selectedDetector?.class_mapping_version ?? '—' : model.mapping ? t(model.mapping) : '—'}</td>
                    <td className="r" title={model.kind === 'vlm' ? t('configuration.models.vlm.thresholdTitle') : undefined}>{model.kind === 'detector' ? t('configuration.models.detector.byAnalysis') : model.kind === 'vlm' ? (vlmSettings?.confidence_threshold != null ? formatNumber(vlmSettings.confidence_threshold, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—') : model.confidence ?? '—'}</td>
                    <td><span className={model.badge}>{model.kind === 'detector' ? detectorLoading ? t('configuration.loading') : detectorError ? t('configuration.models.status.loadFailed') : selectedDetector ? t('configuration.models.status.registered') : t('configuration.models.status.unregistered') : model.kind === 'vlm' && vlmSettings ? vlmSettings.api_key_configured ? t('configuration.models.status.configured') : t('configuration.models.status.unconfigured') : t(model.status)}</span></td>
                    <td className="r"><EditIconButton label={model.kind === 'detector' ? t('configuration.models.editDetector') : t('configuration.models.editModel')} disabled={model.kind === 'detector' ? !canConfigureVlm || detectorLoading || !!detectorError : model.kind === 'vlm' ? !canConfigureVlm : !canWrite} onBlocked={() => { if (model.kind === 'vlm') setEditingVlm(true); if (model.kind === 'detector') setEditingDetector(true); }} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {vlmError && <p role="alert" className="lx-gap__notice">{t('configuration.models.vlmLoadFailed', { error: vlmError })}</p>}
          {detectorError && <p role="alert" className="lx-gap__notice">{t('configuration.models.detectorLoadFailed', { error: detectorError })}</p>}
          <div className="lx-card__foot"><span>{t('configuration.models.foot')}</span></div>
        </>
      )}

    </section>
    {editingVlm && <VlmSettingsModal onClose={() => setEditingVlm(false)} onSaved={acceptVlm} />}
    {editingDetector && <DetectorSettingsModal initialModel={selectedDetector} canRegister={canManageWorker} onClose={() => setEditingDetector(false)} onSelected={model => {
      setDetectorModel(model);
      setDetectorArtifacts(current => current.some(value => value.id === model.id) ? current : [...current, model]);
    }} />}
    {tab === 'guideline' && guidelineExtra}
    </>
  );
}

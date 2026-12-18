'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { errorMessage } from '@/lib/api/errors';
import { useT } from '@/lib/i18n';
import { listDetectorArtifacts, registerDetectorArtifact, type RegisteredDetector } from '@/lib/execution/api';

interface Props {
  onClose: () => void;
  onSelected: (model: RegisteredDetector) => void;
  initialModel?: RegisteredDetector;
  canRegister: boolean;
}

export function DetectorSettingsModal({ onClose, onSelected, initialModel, canRegister }: Props) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [artifacts, setArtifacts] = useState<RegisteredDetector[]>([]);
  const [artifactId, setArtifactId] = useState(initialModel ? String(initialModel.id) : '');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    dialog.current?.showModal();
    const controller = new AbortController();
    listDetectorArtifacts(controller.signal).then(values => {
      if (!controller.signal.aborted) setArtifacts(values);
    }).catch(err => { if (!controller.signal.aborted) setError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  async function register() {
    if (busy || !canRegister) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const values = await registerDetectorArtifact();
      setArtifacts(values);
      setNotice(t('configuration.detector.registered'));
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  const selected = artifacts.find(model => String(model.id) === artifactId);
  return <dialog ref={dialog} className="lx-gap-dialog" aria-labelledby="detector-model-title"
    onClose={() => { onClose(); requestAnimationFrame(() => opener.current?.focus()); }}
    onCancel={event => { if (busy) event.preventDefault(); }}
    onClick={event => { if (event.target === dialog.current && !busy) dialog.current?.close(); }}>
    <div className="lx-gap">
      <header className="lx-gap__head"><div>
        <h2 id="detector-model-title">{t('configuration.models.editDetector')}</h2>
        <p>{t('configuration.detector.leadBefore')}<Link href="/analysis/config">{t('layout.flow.analysis.config')}</Link>{t('configuration.detector.leadAfter')}</p>
      </div><button type="button" className="lx-gap__close" aria-label={t('configuration.closeDialog')} disabled={busy} onClick={() => dialog.current?.close()}>×</button></header>
      <div className="lx-gap__body lx-stack">
        <div className="lx-field"><label className="lx-label" htmlFor="detector-artifact">{t('configuration.detector.model')}</label>
          <select id="detector-artifact" className="lx-select" value={artifactId} disabled={loading || busy} onChange={event => setArtifactId(event.target.value)}>
            <option value="">{loading ? t('configuration.detector.loadingModels') : t('configuration.detector.chooseModel')}</option>
            {artifacts.map(model => <option key={model.id} value={model.id}>{model.name} · {model.version}</option>)}
          </select>
          {!loading && artifacts.length === 0 && <p>{t('configuration.detector.none')}</p>}
          {selected && <p className="lx-hint">{t('configuration.detector.mapping')}: {selected.class_mapping_version} · Checksum: <span className="lx-mono">{selected.checksum}</span></p>}
          <p className="lx-hint">{t('configuration.detector.selectionHint')}</p>
        </div>
        <button type="button" className="lx-btn" disabled={!canRegister || busy || loading} onClick={register}>{busy ? t('configuration.detector.verifying') : t('configuration.detector.register')}</button>
        <p className="lx-hint">{t('configuration.detector.registerHint')}</p>
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <div className="lx-gap__actions">
          <button type="button" className="lx-btn" disabled={busy} onClick={() => dialog.current?.close()}>{t('configuration.close')}</button>
          <button type="button" className="lx-btn lx-btn--primary" disabled={!selected || busy} onClick={() => { if (selected) onSelected(selected); dialog.current?.close(); }}>{t('configuration.detector.select')}</button>
        </div>
      </div>
    </div>
  </dialog>;
}

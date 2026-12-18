'use client';

import React, { useEffect, useState } from 'react';
import { apiClient, ApiRequestError } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/errors';
import { useI18n, type MessageKey } from '@/lib/i18n';
import type { components } from '@/lib/api/contract';

type Config = components['schemas']['WorkerConfig'];
type Envelope = components['schemas']['WorkerEnvelope'];
type Probe = components['schemas']['WorkerProbe'];
const EMPTY: Config = { revision: 0, name: '', url: '', credential_ref: '', enabled: true, timeout_seconds: 120 };
const STATE_KEYS: Record<Probe['state'], MessageKey> = {
  ready: 'configuration.worker.state.ready', unavailable: 'configuration.worker.state.unavailable', disabled: 'configuration.worker.state.disabled',
};

export function GpuWorkerPanel() {
  const { t, formatDateTime } = useI18n();
  const [saved, setSaved] = useState<Envelope | null>(null);
  const [form, setForm] = useState<Config>(EMPTY);
  const [result, setResult] = useState<Probe | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dirty = !saved?.config || JSON.stringify(saved.config) !== JSON.stringify(form);
  const detectorReady = result?.state === 'ready' && result.model?.verified === true;

  useEffect(() => {
    const controller = new AbortController();
    apiClient.GET('/api/gpu-worker/config/', { signal: controller.signal, cache: 'no-store' })
      .then(({ data, error, response }) => {
        if (controller.signal.aborted) return;
        if (error || !data) throw new ApiRequestError(response.status, error, response.headers);
        setSaved(data); setForm(data.config ?? EMPTY);
      }).catch((e: unknown) => { if (!controller.signal.aborted) setError(errorMessage(e)); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);

  function change<K extends keyof Config>(key: K, value: Config[K]) {
    setForm(old => ({ ...old, [key]: value }));
    setResult(null); setNotice(null);
  }

  async function act(action: 'save' | 'probe' | 'reload') {
    setBusy(true); setError(null); setNotice(null); setResult(null);
    try {
      if (action === 'probe') {
        const reply = await apiClient.POST('/api/gpu-worker/probe/', { body: { revision: form.revision } });
        if (reply.error || !reply.data) throw new ApiRequestError(reply.response.status, reply.error, reply.response.headers);
        setResult(reply.data); // 200 is NOT success: only state=ready means ready.
      } else {
        const reply = action === 'save'
          ? await apiClient.PUT('/api/gpu-worker/config/', { body: form })
          : await apiClient.GET('/api/gpu-worker/config/', { cache: 'no-store' });
        if (reply.error || !reply.data) throw new ApiRequestError(reply.response.status, reply.error, reply.response.headers);
        setSaved(reply.data); setForm(reply.data.config ?? EMPTY);
        if (action === 'save') setNotice(t('configuration.worker.saved'));
      }
    } catch (e: unknown) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  }

  return <div className="lx-card__body lx-stack" aria-busy={busy}>
    <p className="lx-muted">{t('configuration.worker.intro')}</p>
    <p className="lx-hint">{t('configuration.worker.hint')}</p>
    {busy && <p role="status">{t('configuration.worker.processing')}</p>}
    {error && <div className="lx-notice lx-notice--warning" role="alert">{error}</div>}
    {notice && <p role="status">{notice}</p>}
    {saved && <>
      {!saved.credential_refs.length && <p className="lx-notice lx-notice--warning">{t('configuration.worker.needCredential')}</p>}
      <form className="lx-stack" aria-label={t('configuration.worker.formAria')} onSubmit={e => { e.preventDefault(); void act('save'); }}>
        <fieldset disabled={busy} className="lx-fieldset lx-stack">
          <div className="lx-scroll"><table className="lx-table"><thead><tr><th>{t('configuration.worker.col.param')}</th><th>{t('configuration.worker.col.value')}</th></tr></thead><tbody>
            <tr><td><label htmlFor="worker-name">{t('configuration.worker.name')}</label></td><td><input id="worker-name" className="lx-input" value={form.name} maxLength={128} required onChange={e => change('name', e.target.value)} /></td></tr>
            <tr><td><label htmlFor="worker-url">{t('configuration.worker.url')}</label></td><td><input id="worker-url" className="lx-input" type="url" value={form.url} maxLength={255} placeholder="https://gpu-worker.tailnet.ts.net" required onChange={e => change('url', e.target.value)} /><small className="lx-hint">{t('configuration.worker.allowedHosts', { hosts: saved.allowed_hosts.join(', ') || t('configuration.worker.notDeclared') })}</small></td></tr>
            <tr><td><label htmlFor="worker-credential">{t('configuration.worker.credential')}</label></td><td><select id="worker-credential" className="lx-select" value={form.credential_ref} required onChange={e => change('credential_ref', e.target.value)}><option value="">{t('configuration.worker.chooseCredential')}</option>{saved.credential_refs.map(ref => <option key={ref} value={ref}>{ref}</option>)}</select><small className="lx-hint">{t('configuration.worker.noToken')}</small></td></tr>
            <tr><td><label htmlFor="worker-timeout">{t('configuration.worker.timeout')}</label></td><td><input id="worker-timeout" className="lx-input" type="number" min={10} max={1800} value={form.timeout_seconds} required onChange={e => change('timeout_seconds', Number(e.target.value))} /></td></tr>
            <tr><td><label htmlFor="worker-enabled">{t('configuration.worker.enabled')}</label></td><td><input id="worker-enabled" type="checkbox" checked={form.enabled} onChange={e => change('enabled', e.target.checked)} /></td></tr>
          </tbody></table></div>
          <div className="lx-actions"><button className="lx-btn lx-btn--primary" type="submit" disabled={!dirty || !saved.credential_refs.length}>{t('configuration.worker.save')}</button><button className="lx-btn" type="button" disabled={dirty || !form.revision} onClick={() => void act('probe')}>{t('configuration.worker.probe')}</button><button className="lx-btn" type="button" onClick={() => void act('reload')}>{t('configuration.worker.reload')}</button></div>
        </fieldset>
      </form>
      <p className="lx-hint">{t('configuration.worker.saveFirst')}</p>
      <div className="lx-scroll"><table className="lx-table" aria-label={t('configuration.worker.statusAria')}><thead><tr><th>{t('configuration.worker.col.status')}</th><th>Detector</th><th>{t('configuration.worker.col.device')}</th><th>Model</th><th>{t('configuration.worker.col.mapping')}</th><th>Checksum</th><th>{t('configuration.worker.col.checkedAt')}</th></tr></thead><tbody><tr>
        <td><span className={`lx-badge${result?.state === 'ready' ? ' lx-badge--success' : result?.state === 'unavailable' ? ' lx-badge--warning' : ''}`}>{result ? t(STATE_KEYS[result.state]) : t('configuration.worker.notChecked')}</span></td>
        <td>{detectorReady ? t('configuration.worker.detector.verified') : result?.state === 'disabled' ? t('configuration.worker.detector.unused') : t('configuration.worker.detector.unverified')}</td>
        <td>{result?.device ?? '—'}</td><td>{result?.model?.version ?? '—'}</td><td>{result?.model?.class_mapping_version ?? '—'}</td><td className="lx-mono">{result?.model?.sha256 ?? '—'}</td><td>{result ? formatDateTime(result.checked_at) : '—'}</td>
      </tr></tbody></table></div>
      <p className="lx-hint">{t('configuration.worker.detectorHint')}</p>
      {result && <p role="status">{result.message}</p>}
    </>}
    {!saved && !busy && <button type="button" className="lx-btn" onClick={() => void act('reload')}>{t('configuration.retry')}</button>}
  </div>;
}

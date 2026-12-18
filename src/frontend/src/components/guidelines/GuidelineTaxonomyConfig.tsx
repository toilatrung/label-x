'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/auth-context';
import { DatasetPicker } from '@/lib/execution/DatasetPicker';
import { errorMessage } from '@/lib/api/errors';
import { useI18n } from '@/lib/i18n';
import { getDatasetGuideline, listGuidelineVersions, setDatasetGuideline } from '@/lib/guidelines/config-api';
import { GuidelineImportModal } from './GuidelineImportModal';
import { cursorFrom } from '@/lib/execution/api';

export function GuidelineTaxonomyConfig() {
  const { t, formatDate } = useI18n();
  const { session, datasetId } = useAuth();
  const client = useQueryClient();
  const canWrite = session?.roles.some(({ role, dataset_id }) =>
    (role === 'qc_admin' || role === 'super_admin') && (dataset_id === null || dataset_id === datasetId)) ?? false;
  const canImport = session?.roles.some(({ role }) => role === 'qc_admin' || role === 'super_admin') ?? false;
  const [cursor, setCursor] = useState<string | undefined>();
  const [version, setVersion] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const versions = useQuery({ queryKey: ['guideline-versions', session?.user.id, cursor],
    queryFn: ({ signal }) => listGuidelineVersions(cursor, signal), retry: false });
  const binding = useQuery({ queryKey: ['dataset-guideline', session?.user.id, datasetId],
    queryFn: ({ signal }) => getDatasetGuideline(datasetId!, signal), enabled: defaultsOpen && datasetId !== null, retry: false });
  async function save() {
    if (busy || !canWrite || !datasetId || !version || !binding.data) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const result = await setDatasetGuideline(datasetId, version, binding.data.revision);
      client.setQueryData(['dataset-guideline', session?.user.id, datasetId], result);
      setNotice(t('configuration.taxonomy.savedDefault', { version: result.guideline_version }));
    } catch (err) {
      setError(errorMessage(err));
      await binding.refetch();
    } finally { setBusy(false); }
  }
  return <section className="lx-card" aria-label={t('configuration.taxonomy.library')}>
    <header className="lx-card__head"><h2 className="lx-h2">{t('configuration.taxonomy.library')}</h2>{canImport && <button className="lx-btn lx-btn--primary" type="button" onClick={() => setImportOpen(true)}>{t('configuration.import.title')}</button>}</header>
    <div className="lx-card__body lx-stack">
      <p className="lx-hint">{t('configuration.taxonomy.libraryHint')}</p>
      {versions.isPending && <p role="status">{t('configuration.taxonomy.loadingLibrary')}</p>}
      {versions.data && <div className="lx-scroll"><table className="lx-table">
        <thead><tr><th>Guideline</th><th>Taxonomy</th><th>Rule</th><th>{t('configuration.taxonomy.col.importedAt')}</th><th>{t('configuration.taxonomy.col.status')}</th></tr></thead>
        <tbody>{versions.data.results.map(item => <tr key={item.version}>
          <td className="lx-mono">{item.version}</td><td>{item.taxonomy_version ?? t('configuration.taxonomy.none')}</td>
          <td>{item.rule_count}</td><td>{item.effective_from ? formatDate(item.effective_from) : '—'}</td>
          <td>{item.taxonomy_ready ? t('configuration.taxonomy.ready') : t('configuration.taxonomy.needed')}</td>
        </tr>)}{versions.data.results.length === 0 && <tr><td colSpan={5}>{t('configuration.taxonomy.noVersions')}</td></tr>}</tbody>
      </table></div>}
      {versions.data?.next && <button className="lx-btn" type="button" onClick={() => { setCursor(cursorFrom(versions.data?.next) ?? undefined); setVersion(''); }}>{t('configuration.taxonomy.nextPage')}</button>}
      <details onToggle={event => setDefaultsOpen(event.currentTarget.open)}>
        <summary>{t('configuration.taxonomy.defaultSummary')}</summary>
        <div className="lx-stack">
      <p className="lx-hint">{t('configuration.taxonomy.defaultHint')}</p>
      <DatasetPicker onChange={() => { setVersion(''); setNotice(null); setError(null); }} />
      {datasetId && binding.isPending && <p role="status">{t('configuration.taxonomy.loadingBinding')}</p>}
      {binding.data && <p>{t('configuration.taxonomy.currentDefault')}: <strong>{binding.data.guideline_version ?? t('configuration.taxonomy.unconfigured')}</strong> · Taxonomy: {binding.data.taxonomy_version ?? t('configuration.taxonomy.none')}</p>}
      <div className="lx-field">
        <label className="lx-label" htmlFor="dataset-guideline-version">{t('configuration.taxonomy.defaultLabel')}</label>
        <select id="dataset-guideline-version" className="lx-select" value={version} disabled={!canWrite || busy || versions.isPending} onChange={event => setVersion(event.target.value)}>
          <option value="">{t('configuration.taxonomy.chooseWithTaxonomy')}</option>
          {versions.data?.results.map(item => <option key={item.version} value={item.version} disabled={!item.taxonomy_ready}>{item.version} · {item.taxonomy_version ?? t('configuration.taxonomy.noTaxonomy')}</option>)}
        </select>
      </div>
      {canWrite && <button type="button" className="lx-btn lx-btn--primary" disabled={busy || !datasetId || !version || !binding.data} onClick={save}>{t('configuration.taxonomy.saveDefault')}</button>}
        </div>
      </details>
      {(error || versions.isError || binding.isError) && <p role="alert" className="lx-callout">{error ?? errorMessage(versions.error ?? binding.error)}</p>}
      {notice && <p role="status" className="lx-callout">{notice}</p>}
    </div>
    {importOpen && <GuidelineImportModal onClose={() => setImportOpen(false)} onImported={result => {
      setNotice(t(result.skipped ? 'configuration.taxonomy.alreadyExists' : 'configuration.taxonomy.imported', { version: result.version }));
      setVersion(result.version); setCursor(undefined);
      void client.invalidateQueries({ queryKey: ['guideline-versions'] });
      void client.invalidateQueries({ queryKey: ['guideline-rules'] });
      void client.invalidateQueries({ queryKey: ['snapshot-guideline-versions'] });
    }} />}
  </section>;
}

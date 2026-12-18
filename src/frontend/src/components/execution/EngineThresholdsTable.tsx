'use client';

import React from 'react';
import Link from 'next/link';
import type { components } from '@/lib/api/contract';
import { useI18n, type MessageKey } from '@/lib/i18n';

type TFn = ReturnType<typeof useI18n>['t'];

export type ConfigVersion = components['schemas']['ConfigVersion'];

export interface EngineThresholdsTableProps {
  config: ConfigVersion | null;
  isLoading?: boolean;
  error?: string | null;
  hasPermission?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  layout?: 'thresholds' | 'analysis';
  topSlot?: React.ReactNode;
}

export interface EngineMeta {
  key: string;
  /** Message keys, translated at render (module-level data must not hold translated text). */
  nameKey: MessageKey;
  subKey: MessageKey;
  formatParams: (params: Record<string, unknown>, t: TFn) => string | null;
}

export const ENGINES_META: EngineMeta[] = [
  {
    key: 'schema',
    nameKey: 'analysis.engines.schema.name',
    subKey: 'analysis.engines.schema.sub',
    formatParams: (params, t) => {
      const parts: string[] = [];
      if (typeof params.taxonomy_version === 'string' && params.taxonomy_version.trim()) {
        parts.push(params.taxonomy_version);
      }
      if (typeof params.required_attributes === 'boolean') {
        parts.push(params.required_attributes ? t('analysis.engines.schema.required') : t('analysis.engines.schema.notRequired'));
      } else if (typeof params.required_attributes === 'string' && params.required_attributes.trim()) {
        parts.push(params.required_attributes);
      }
      return parts.length > 0 ? parts.join(' · ') : null;
    },
  },
  {
    key: 'geometry',
    nameKey: 'analysis.engines.geometry.name',
    subKey: 'analysis.engines.geometry.sub',
    formatParams: (params, t) => {
      const parts: string[] = [];
      if (typeof params.tolerance_px === 'number') {
        parts.push(t('analysis.engines.geometry.tolerance', { n: params.tolerance_px }));
      }
      if (typeof params.min_area_px === 'number') {
        parts.push(t('analysis.engines.geometry.minArea', { n: params.min_area_px }));
      }
      return parts.length > 0 ? parts.join(' · ') : null;
    },
  },
  {
    key: 'duplicate',
    nameKey: 'analysis.engines.duplicate.name',
    subKey: 'analysis.engines.duplicate.sub',
    formatParams: (params, t) => {
      const parts: string[] = [];
      if (typeof params.iou_threshold === 'number') {
        parts.push(t('analysis.engines.duplicate.iou', { n: params.iou_threshold }));
      }
      if (typeof params.same_class === 'boolean') {
        parts.push(params.same_class ? t('analysis.engines.duplicate.sameClass') : t('analysis.engines.duplicate.otherClass'));
      }
      return parts.length > 0 ? parts.join(' · ') : null;
    },
  },
  {
    key: 'detector',
    nameKey: 'analysis.engines.detector.name',
    subKey: 'analysis.engines.detector.sub',
    formatParams: (params, t) => {
      const parts: string[] = [];
      if (typeof params.model_version === 'string' && params.model_version.trim()) {
        parts.push(params.model_version);
      }
      if (typeof params.confidence_threshold === 'number') {
        parts.push(t('analysis.engines.detector.confidence', { n: params.confidence_threshold }));
      }
      return parts.length > 0 ? parts.join(' · ') : null;
    },
  },
  {
    key: 'vlm',
    nameKey: 'analysis.engines.vlm.name',
    subKey: 'analysis.engines.vlm.sub',
    formatParams: (params, t) => {
      const parts: string[] = [];
      if (typeof params.model_version === 'string' && params.model_version.trim()) {
        parts.push(params.model_version);
      }
      if (typeof params.max_candidates === 'number') {
        parts.push(t('analysis.engines.vlm.maxCandidates', { n: params.max_candidates }));
      }
      return parts.length > 0 ? parts.join(' · ') : null;
    },
  },
  {
    key: 'metric',
    nameKey: 'analysis.engines.metric.name',
    subKey: 'analysis.engines.metric.sub',
    formatParams: (params) => {
      const parts: string[] = [];
      if (typeof params.benchmark === 'string' && params.benchmark.trim()) {
        parts.push(`Benchmark: ${params.benchmark}`);
      }
      if (typeof params.ground_truth === 'string' && params.ground_truth.trim()) {
        parts.push(`Ground Truth: ${params.ground_truth}`);
      }
      return parts.length > 0 ? parts.join(' · ') : null;
    },
  },
];

export function EngineThresholdsTable({
  config,
  isLoading = false,
  error = null,
  hasPermission = true,
  emptyTitle,
  emptyDescription,
  layout = 'thresholds',
  topSlot,
}: EngineThresholdsTableProps) {
  const { t, formatDateTime } = useI18n();
  if (!hasPermission) {
    return (
      <section className="lx-card" aria-label={t('analysis.engines.ariaLabel')}>
        {topSlot}
        <header className="lx-card__head">
          <span className="lx-cell__main">{t('analysis.engines.title')}</span>
          <span className="lx-subtle">{t('analysis.engines.readOnly')}</span>
        </header>
        <div className="lx-card__body">
          <div className="lx-callout" role="note">
            <strong>{t('analysis.engines.accessLimited')}</strong>
            <div>
              {t('analysis.engines.noPermission')}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className="lx-card" aria-label={t('analysis.engines.ariaLabel')}>
        {topSlot}
        <header className="lx-card__head">
          <span className="lx-cell__main">{t('analysis.engines.title')}</span>
          <span className="lx-subtle">{t('analysis.engines.readOnly')}</span>
        </header>
        <div className="lx-card__body">
          <div className="lx-callout" role="alert">
            <strong>{t('analysis.engines.loadFailed')}</strong>
            <div>{error}</div>
          </div>
        </div>
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="lx-card" aria-label={t('analysis.engines.ariaLabel')}>
        {topSlot}
        <header className="lx-card__head">
          <span className="lx-cell__main">{t('analysis.engines.title')}</span>
          <span className="lx-subtle">{t('analysis.engines.readOnly')}</span>
        </header>
        <div className="lx-scroll">
          <table className="lx-table">
            <tbody>
              <tr>
                <td className="c lx-subtle" colSpan={4}>
                  {t('analysis.engines.loading')}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  if (!config) {
    return (
      <section className="lx-card" aria-label={t('analysis.engines.ariaLabel')}>
        {topSlot}
        <header className="lx-card__head">
          <span className="lx-cell__main">{t('analysis.engines.title')}</span>
          <span className="lx-subtle">{t('analysis.engines.readOnly')}</span>
        </header>
        <div className="lx-card__body">
          <div className="lx-callout lx-callout--neutral" role="status">
            <strong>{emptyTitle ?? t('analysis.engines.emptyTitle')}</strong>
            <div>
              {emptyDescription ?? t('analysis.engines.emptyDesc')}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const rawEngines = (config.engines || {}) as Record<string, unknown>;
  const enabledCount = ENGINES_META.filter((meta) => {
    const value = rawEngines[meta.key];
    return typeof value === 'object' && value !== null && (value as Record<string, unknown>).enabled === true;
  }).length;

  return (
    <section className="lx-card" aria-label={t('analysis.engines.ariaLabel')}>
      {topSlot}
      <header className="lx-card__head">
        {layout === 'analysis' ? <><h2 className="lx-h2">{t('analysis.engines.heading')}</h2><span className="lx-hint">{t('analysis.engines.enabledCount', { on: enabledCount, total: ENGINES_META.length })} · <span className="lx-mono">{config.name}</span> (#{config.id})</span></> : <><div className="lx-row"><span className="lx-cell__main">{t('analysis.engines.title')}</span><span className="lx-hint">{t('analysis.engines.publishedVersion')} <strong className="lx-mono">{config.name}</strong> (#{config.id})</span></div><span className="lx-subtle">{t('analysis.engines.readOnlyPublished')}</span></>}
      </header>
      {layout === 'thresholds' && <div className="lx-card__body"><div className="lx-callout lx-callout--info" role="note"><strong>{t('analysis.engines.statusNoteTitle')}</strong><div>{t('analysis.engines.statusNote')}</div></div></div>}
      <div className="lx-scroll">
        <table className="lx-table lx-table--min-700">
          <thead>
            {layout === 'analysis' ? <tr><th>{t('analysis.engines.col.on')}</th><th>Engine</th><th>{t('analysis.engines.col.current')}</th><th aria-label={t('analysis.engines.col.actions')} /></tr> : <tr><th>{t('analysis.engines.col.configStatus')}</th><th>Engine</th><th>{t('analysis.engines.col.version')}</th><th>{t('analysis.engines.col.params')}</th></tr>}
          </thead>
          <tbody>
            {ENGINES_META.map((meta) => {
              const engineConf =
                typeof rawEngines[meta.key] === 'object' && rawEngines[meta.key] !== null
                  ? (rawEngines[meta.key] as Record<string, unknown>)
                  : undefined;

              const isEnabled =
                engineConf && typeof engineConf.enabled === 'boolean'
                  ? engineConf.enabled
                  : null;

              const version =
                engineConf && typeof engineConf.version === 'string' && engineConf.version.trim()
                  ? engineConf.version
                  : '—';

              const params =
                engineConf && typeof engineConf.params === 'object' && engineConf.params !== null
                  ? (engineConf.params as Record<string, unknown>)
                  : {};

              const effectiveThreshold = meta.formatParams(params, t);
              const engineName = t(meta.nameKey);
              const editTip = t('analysis.engines.chooseBenchmark');
              const hasParams = Object.keys(params).length > 0;

              const configuration = meta.key === 'metric' && !hasParams
                ? <span className="lx-badge lx-badge--warning">{t('analysis.engines.noGroundTruth')}</span>
                : effectiveThreshold
                  ? <><div className={layout === 'analysis' ? 'lx-muted' : 'lx-cell__main'}>{layout === 'analysis' && version !== '—' ? `${version} · ` : ''}{effectiveThreshold}</div>{hasParams && layout !== 'analysis' && <div className="lx-cell__sub lx-mono">{JSON.stringify(params)}</div>}</>
                  : hasParams
                    ? <div className="lx-cell__main lx-mono">{JSON.stringify(params)}</div>
                    : <span className="lx-subtle">{isEnabled === false && layout === 'analysis' ? t('analysis.engines.offNotChecked') : t('analysis.engines.notConfigured')}</span>;

              return (
                <tr key={meta.key}>
                  <td>
                    {layout === 'analysis' ? <label className="lx-switch"><input type="checkbox" checked={isEnabled === true} disabled aria-label={`${engineName}: ${isEnabled === true ? t('analysis.engines.state.on') : isEnabled === false ? t('analysis.engines.state.off') : t('analysis.engines.state.undeclared')}`} readOnly /><span /></label> : isEnabled === true ? <span className="lx-badge lx-badge--success">{t('analysis.engines.badge.on')}</span> : isEnabled === false ? <span className="lx-badge">{t('analysis.engines.badge.off')}</span> : <span className="lx-badge">{t('analysis.engines.badge.undeclared')}</span>}
                  </td>
                  <td>
                    <div className="lx-cell__main">{engineName}</div>
                    <div className="lx-cell__sub">{t(meta.subKey)}</div>
                  </td>
                  {layout === 'thresholds' && <td><span className="lx-mono">{version}</span></td>}
                  <td>{configuration}</td>
                  {layout === 'analysis' && <td className="r"><Link className="lx-iconbtn" href={meta.key === 'metric' ? '/calibration/benchmark' : '/configuration/rules-thresholds'} data-tip={meta.key === 'metric' ? editTip : t('analysis.engines.editEngine')} aria-label={meta.key === 'metric' ? editTip : t('analysis.engines.editNamed', { name: engineName })}><svg viewBox="0 0 16 16" aria-hidden="true"><path d={meta.key === 'metric' ? 'M3 8h10M9 4l4 4-4 4' : 'M3 13l.7-3L10.5 3.2a1.4 1.4 0 0 1 2 2L5.7 12 3 13z'} /></svg></Link></td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <footer className="lx-card__foot">
        <span>
          {layout === 'analysis' ? t('analysis.engines.publishedAtA') : t('analysis.engines.publishedAtB')}
          {formatDateTime(config.published_at ?? config.created_at)}
          {layout === 'analysis' ? t('analysis.engines.footA') : <>{t('analysis.engines.footB1')} <span className="lx-mono">params</span> {t('analysis.engines.footB2')}</>}
        </span>
      </footer>
    </section>
  );
}

'use client';

import React, { useState } from 'react';
import { useT, type MessageKey } from '@/lib/i18n';
import { RANDOM_AUDIT_FIELDS, RANDOM_AUDIT_ROWS, RISK_ROWS } from '@/lib/calibration/sample-data';

type Tab = 'random' | 'risk';
const TABS: ReadonlyArray<[Tab, MessageKey]> = [['random', 'calibration.audit.tab.random'], ['risk', 'calibration.audit.tab.risk']];

export function AuditSamplingHeader() {
  const t = useT();
  return (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('calibration.audit.title')}</h1>
        <p className="lx-lead">{t('calibration.audit.lead')}</p>
      </div>
      <div className="lx-actions">
        {/* TODO(backend): POST /api/audit-samples/ (chặn, không gọi API giả) */}
        <button type="button" className="lx-btn lx-btn--primary">{t('calibration.audit.create')}</button>
      </div>
    </div>
  );
}

export function AuditSamplingBody() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('random');
  return (
    <>
      {/* TODO(backend): GET /api/audit-samples/?stream=random|risk */}
      <section className="lx-card" aria-label={t('calibration.audit.aria')}>
        <div className="lx-tabs lx-tabs--inset" role="tablist">
          {TABS.map(([key, labelKey]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`lx-tab${tab === key ? ' is-active' : ''}`} onClick={() => setTab(key)}>{t(labelKey)}</button>)}
        </div>
        {tab === 'random' && (
          <>
            <div className="lx-card__body lx-grid lx-grid--4">
              {RANDOM_AUDIT_FIELDS.map((f) => (
                <div key={f.k} className="lx-field"><span className="lx-label">{t(f.k)}</span><span className={[f.mono ? 'lx-mono' : '', f.warn ? 'is-warn lx-strong' : ''].filter(Boolean).join(' ') || undefined}>{typeof f.v === 'string' ? f.v : t(f.v.key, f.v.params)}</span></div>
              ))}
            </div>
            <div className="lx-scroll">
              <table className="lx-table lx-table--min-640">
                <thead><tr><th>Frame</th><th>Task · Job</th><th>{t('calibration.audit.col.reviewStatus')}</th><th>{t('calibration.audit.col.result')}</th></tr></thead>
                <tbody>
                  {RANDOM_AUDIT_ROWS.map((r) => (
                    <tr key={r.frame}>
                      <td className="lx-mono">{r.frame}</td><td className="lx-muted">{r.job}</td>
                      <td><span className={`lx-badge${r.status.tone ? ` lx-badge--${r.status.tone}` : ''}`}>{t(r.status.label)}</span></td>
                      <td className={r.result ? undefined : 'lx-subtle'}>{r.result ? t(r.result.key, r.result.params) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {tab === 'risk' && (
          <>
            <div className="lx-callout lx-callout--info lx-callout--flush"><span className="lx-callout__text lx-text-13">{t('calibration.audit.riskNote')}</span></div>
            <div className="lx-scroll">
              <table className="lx-table lx-table--min-640">
                <thead><tr><th>{t('calibration.audit.col.riskCriterion')}</th><th className="r">{t('calibration.audit.col.framesSelected')}</th><th className="r">{t('calibration.audit.col.confirmedErrors')}</th><th className="r">{t('calibration.audit.col.rate')}</th></tr></thead>
                <tbody>{RISK_ROWS.map((r) => <tr key={r.name}><td className="lx-cell__main">{t(r.name)}</td><td className="r">{r.n}</td><td className="r">{r.errors}</td><td className="r">{r.rate}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </>
  );
}

'use client';

import React, { useState } from 'react';
import { useT, type MessageKey } from '@/lib/i18n';
import { MODEL_ROWS, REVIEWER_ROWS } from '@/lib/calibration/sample-data';

type Tab = 'reviewer' | 'model';
const TABS: ReadonlyArray<[Tab, MessageKey]> = [['reviewer', 'calibration.cal.tab.reviewer'], ['model', 'calibration.cal.tab.model']];
const DASH = <span className="lx-subtle">—</span>;

export function CalibrationHeader() {
  const t = useT();
  return (
    <div className="lx-head">
      <div className="lx-head__text">
        <h1 className="lx-h1">{t('calibration.cal.title')}</h1>
        <p className="lx-lead">{t('calibration.cal.lead')}</p>
      </div>
      <div className="lx-actions">
        {/* TODO(backend): POST /api/calibration/assignments/ (chặn, không gọi API giả) */}
        <button type="button" className="lx-btn lx-btn--primary">{t('calibration.cal.assign')}</button>
      </div>
    </div>
  );
}

export function CalibrationBody() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('reviewer');
  return (
    <>
      {/* TODO(backend): GET /api/calibration/reviewers/ ; GET /api/calibration/models/ */}
      <section className="lx-card" aria-label={t('calibration.cal.aria')}>
        <div className="lx-tabs lx-tabs--inset" role="tablist">
          {TABS.map(([key, labelKey]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={`lx-tab${tab === key ? ' is-active' : ''}`} onClick={() => setTab(key)}>{t(labelKey)}</button>)}
        </div>
        {tab === 'reviewer' && (
          <>
            <div className="lx-scroll">
              <table className="lx-table lx-table--min-760">
                <thead><tr><th>Reviewer</th><th className="r">{t('calibration.cal.col.agreement')}</th><th className="r">{t('calibration.cal.col.missed')}</th><th className="r">{t('calibration.cal.col.falseAlarm')}</th><th>{t('calibration.cal.col.last')}</th></tr></thead>
                <tbody>{REVIEWER_ROWS.map((r) => <tr key={r.name}><td className="lx-cell__main">{r.name}</td><td className="r">{r.agree}</td><td className={r.missedWarn ? 'r is-warn' : 'r'}>{r.missed}</td><td className="r">{r.falseAlarm}</td><td className="lx-muted">{r.last}</td></tr>)}</tbody>
              </table>
            </div>
            <div className="lx-card__foot"><span>{t('calibration.cal.reviewerFoot')}</span></div>
          </>
        )}
        {tab === 'model' && (
          <>
            <div className="lx-scroll">
              <table className="lx-table lx-table--min-760">
                <thead><tr><th>{t('calibration.cal.col.class')}</th><th className="r">{t('calibration.cal.col.threshold')}</th><th className="r">Precision</th><th className="r">Recall</th><th>{t('calibration.cal.col.evalStatus')}</th></tr></thead>
                <tbody>
                  {MODEL_ROWS.map((m) => (
                    <tr key={m.name}>
                      <td className="lx-cell__main">{m.name}</td><td className="r">{m.threshold}</td>
                      <td className={m.warn ? 'r is-warn' : 'r'}>{m.precision ?? DASH}</td><td className="r">{m.recall ?? DASH}</td>
                      <td><span className={`lx-badge lx-badge--${m.status.tone}`}>{t(m.status.label)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lx-card__foot"><span>{t('calibration.cal.modelFoot')}</span></div>
          </>
        )}
      </section>
    </>
  );
}

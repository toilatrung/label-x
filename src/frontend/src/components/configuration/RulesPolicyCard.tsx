'use client';

import React, { useState } from 'react';
import { useT, type MessageKey } from '@/lib/i18n';
import { ConfigTabs, EditIconButton } from './ConfigTabs';

type TabKey = 'rules' | 'gate' | 'sampling';

const TABS: { key: TabKey; label: MessageKey }[] = [
  { key: 'rules', label: 'configuration.rulesCard.tab.rules' },
  { key: 'gate', label: 'configuration.rulesCard.tab.gate' },
  { key: 'sampling', label: 'configuration.rulesCard.tab.sampling' },
];

type Severity = { label: MessageKey; badge: string };
const CRITICAL: Severity = { label: 'configuration.rulesCard.severity.critical', badge: 'lx-badge lx-badge--danger' };
const MEDIUM: Severity = { label: 'configuration.rulesCard.severity.medium', badge: 'lx-badge lx-badge--warning' };
const LIGHT: Severity = { label: 'configuration.rulesCard.severity.light', badge: 'lx-badge' };

// Dữ liệu minh họa lấy từ docs/design/screens/RulesThresholds.dc.html. Chỉ giữ KEY dịch ở mức module.
const RULES: { id: string; name: MessageKey; group: string; threshold: MessageKey | null; severity: Severity; on: boolean }[] = [
  { id: 'S-001', name: 'configuration.rulesCard.rule.S001', group: 'Schema', threshold: null, severity: CRITICAL, on: true },
  { id: 'G-009', name: 'configuration.rulesCard.rule.G009', group: 'Geometry', threshold: 'configuration.rulesCard.threshold.G009', severity: MEDIUM, on: true },
  { id: 'G-014', name: 'configuration.rulesCard.rule.G014', group: 'Geometry', threshold: 'configuration.rulesCard.threshold.G014', severity: MEDIUM, on: true },
  { id: 'D-002', name: 'configuration.rulesCard.rule.D002', group: 'Duplicate', threshold: 'configuration.rulesCard.threshold.D002', severity: MEDIUM, on: true },
  { id: 'A-003', name: 'configuration.rulesCard.rule.A003', group: 'Attribute', threshold: null, severity: LIGHT, on: false },
];

const GATE: { id: string; label: MessageKey; value: string }[] = [
  { id: 't1', label: 'configuration.rulesCard.gate.t1', value: '95%' },
  { id: 't2', label: 'configuration.rulesCard.gate.t2', value: '0' },
  { id: 't3', label: 'configuration.rulesCard.gate.t3', value: '5%' },
  { id: 't4', label: 'configuration.rulesCard.gate.t4', value: '90%' },
  { id: 't5', label: 'configuration.rulesCard.gate.t5', value: '100%' },
];

/**
 * Thẻ ba tab của RulesThresholds theo thiết kế. Toàn bộ dữ liệu là minh họa; chưa có API.
 * TODO(backend): GET /api/config-versions/{id}/rules/ (bảng quy tắc), GET/PATCH ngưỡng phát hành và chính sách lấy mẫu,
 * POST /api/config-versions/ (lưu thành phiên bản mới).
 */
export function RulesPolicyCard({ blockedAction: _blockedAction, onBlocked, canWrite, rulesExtra }: {
  blockedAction: string | null; onBlocked: (action: string) => void; canWrite: boolean;
  /** Nội dung dữ liệu thật (API) chỉ hiện ở tab Quy tắc kiểm tra, ngoài thẻ ba tab của thiết kế. */
  rulesExtra?: React.ReactNode;
}) {
  void _blockedAction;
  const t = useT();
  const [tab, setTab] = useState<TabKey>('rules');
  return (
    <>
    <section className="lx-card" aria-label={t('configuration.rulesCard.aria')}>
      <ConfigTabs tabs={TABS.map(item => ({ key: item.key, label: t(item.label) }))} current={tab} onPick={setTab} label={t('configuration.rulesCard.aria')} />
      {tab === 'rules' && (
        <div className="lx-scroll">
          <table className="lx-table lx-table--min-760">
            <thead><tr>
              <th className="lx-th--toggle">{t('configuration.rulesCard.col.on')}</th><th>{t('configuration.rulesCard.col.code')}</th><th>{t('configuration.rulesCard.col.rule')}</th><th>{t('configuration.rulesCard.col.group')}</th><th>{t('configuration.rulesCard.col.threshold')}</th><th>{t('configuration.rulesCard.col.severity')}</th><th></th>
            </tr></thead>
            <tbody>
              {RULES.map(rule => (
                <tr key={rule.id}>
                  <td><label className="lx-switch"><input type="checkbox" checked={rule.on} disabled readOnly aria-label={rule.id} /><span></span></label></td>
                  <td className="lx-mono">{rule.id}</td>
                  <td className="lx-cell__main">{t(rule.name)}</td>
                  <td className="lx-muted">{rule.group}</td>
                  <td className="lx-muted">{rule.threshold ? t(rule.threshold) : '—'}</td>
                  <td><span className={rule.severity.badge}>{t(rule.severity.label)}</span></td>
                  <td className="r"><EditIconButton label={t('configuration.rulesCard.editRule')} disabled={!canWrite} onBlocked={() => onBlocked(t('configuration.rulesCard.editRule'))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'gate' && (
        <div className="lx-card__body lx-grid lx-grid--3">
          {GATE.map(field => (
            <div className="lx-field" key={field.id}>
              <label className="lx-label" htmlFor={field.id}>{t(field.label)}</label>
              <input id={field.id} className="lx-input" value={field.value} readOnly />
            </div>
          ))}
        </div>
      )}

      {tab === 'sampling' && (
        <div className="lx-card__body lx-grid lx-grid--3">
          <div className="lx-field">
            <label className="lx-label" htmlFor="s1">{t('configuration.rulesCard.sampling.random')}</label>
            <input id="s1" className="lx-input" value="0.8%" readOnly />
            <span className="lx-hint">{t('configuration.rulesCard.sampling.min')}</span>
          </div>
          <div className="lx-field">
            <label className="lx-label" htmlFor="s2">{t('configuration.rulesCard.sampling.risk')}</label>
            <input id="s2" className="lx-input" value="0.8%" readOnly />
          </div>
          <div className="lx-field">
            <label className="lx-label" htmlFor="s3">{t('configuration.rulesCard.sampling.seed')}</label>
            <select id="s3" className="lx-select" disabled><option>{t('configuration.rulesCard.sampling.seedAuto')}</option><option>{t('configuration.rulesCard.sampling.seedManual')}</option></select>
          </div>
        </div>
      )}
    </section>
    {tab === 'rules' && rulesExtra}
    </>
  );
}

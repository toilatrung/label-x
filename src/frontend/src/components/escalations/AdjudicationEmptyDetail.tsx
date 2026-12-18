'use client';

import React from 'react';
import { useT, type MessageKey } from '@/lib/i18n';

const DASH = <span className="lx-subtle">—</span>;

const EMPTY_OUTCOMES: MessageKey[] = ['escalations.outcome.confirm', 'escalations.outcome.reject', 'escalations.outcome.guidelineGap'];

/**
 * Khung chi tiết phân xử theo Escalations.dc.html khi chưa chọn issue. Không có dữ liệu giả: mọi giá trị là "—",
 * điều khiển bị khoá; tab Adjudication dùng dữ liệu thật (API T-038/T-039) nên chỉ hiện nội dung thật sau khi chọn issue.
 */
export function AdjudicationEmptyDetail() {
  const t = useT();
  return (
    <section className="lx-card" aria-label={t('escalations.empty.title')}>
      <div className="lx-card__head"><h2 className="lx-h2">{t('escalations.empty.title')}</h2></div>
      <div className="lx-card__body lx-stack">
        <p className="lx-muted lx-m-0">{t('escalations.empty.hint')}</p>
        <div className="lx-grid lx-grid--3">
          <div className="lx-stack lx-stack--tight"><span className="lx-label">{t('escalations.summary.decisions')}</span>{DASH}</div>
          <div className="lx-stack lx-stack--tight"><span className="lx-label">{t('escalations.summary.evidence')}</span>{DASH}</div>
          <div className="lx-stack lx-stack--tight"><span className="lx-label">{t('escalations.summary.guideline')}</span>{DASH}</div>
        </div>
        <div className="lx-field"><span className="lx-label">{t('escalations.form.outcome')}</span>
          <div className="lx-choices">
            {EMPTY_OUTCOMES.map((labelKey) => (
              <label key={labelKey} className="lx-choice"><input type="radio" name="empty-adjudication" disabled /><span>{t(labelKey)}</span></label>
            ))}
          </div>
        </div>
        <div className="lx-grid lx-grid--3">
          <div className="lx-field"><label className="lx-label" htmlFor="empty-rule">{t('escalations.form.rule')}</label><select id="empty-rule" className="lx-select" disabled><option>—</option></select></div>
          <div className="lx-field"><label className="lx-label" htmlFor="empty-label">{t('escalations.form.label')}</label><select id="empty-label" className="lx-select" disabled><option>—</option></select></div>
          <div className="lx-field"><label className="lx-label" htmlFor="empty-after">{t('escalations.form.after')}</label><select id="empty-after" className="lx-select" disabled><option>—</option></select></div>
        </div>
        <div className="lx-field"><label className="lx-label" htmlFor="empty-reason">{t('escalations.form.reason')}</label><textarea id="empty-reason" className="lx-textarea" disabled placeholder={t('escalations.form.reasonPlaceholder')} /></div>
        <div className="lx-actions lx-actions--end">
          <button type="button" className="lx-btn" disabled>{t('escalations.gap.create')}</button>
          <button type="button" className="lx-btn lx-btn--primary" disabled>{t('escalations.form.save')}</button>
        </div>
      </div>
    </section>
  );
}

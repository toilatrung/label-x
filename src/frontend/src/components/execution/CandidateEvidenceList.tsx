'use client';

import React from 'react';
import type { components } from '@/lib/api/contract';
import { AiReEvaluate } from '@/components/review/AiReEvaluate';
import { useI18n } from '@/lib/i18n';

export type Candidate = components['schemas']['Candidate'];

export interface CandidateEvidenceListProps {
  candidates?: Candidate[] | null;
  rawCount?: number | null;
  dedupCount?: number | null;
  isLoading?: boolean;
  error?: string | null;
  /**
   * Có giá trị khi người xem được đánh giá lại (reviewer, QA Lead, QC Admin, Super Admin): revision
   * Snapshot của run, gửi làm expected_revision. Thêm cột "Đánh giá AI" (BLOCKER-034 B-4).
   */
  reEvaluateRevision?: string | null;
}

export function CandidateEvidenceList({
  candidates,
  rawCount,
  dedupCount,
  isLoading = false,
  error = null,
  reEvaluateRevision = null,
}: CandidateEvidenceListProps) {
  const { t } = useI18n();
  const hasDedup = dedupCount !== undefined && dedupCount !== null;
  const hasRaw = rawCount !== undefined && rawCount !== null;

  return (
    <section className="lx-card" aria-label={t('analysis.cand.aria')}>
      <header className="lx-card__head">
        <div>
          <span className="lx-cell__main">{t('analysis.cand.title')}</span>
        </div>
        <span className="lx-subtle">{t('analysis.cand.readOnly')}</span>
      </header>

      <div className="lx-card__body lx-stack" style={{ gap: 12 }}>
        {hasDedup && (
          <div className="lx-callout lx-callout--info">
            <span className="lx-callout__text" style={{ fontSize: '13px' }}>
              {hasRaw
                ? t('analysis.cand.rawToDedup', { raw: rawCount, dedup: dedupCount })
                : t('analysis.cand.dedupOnly', { dedup: dedupCount })}
            </span>
          </div>
        )}

        {error ? (
          <div className="lx-callout" role="alert">
            <strong>{t('analysis.cand.loadFailed')}</strong>
            <div>{error}</div>
          </div>
        ) : isLoading ? (
          <div className="lx-scroll">
            <table className="lx-table">
              <tbody>
                <tr>
                  <td className="c lx-subtle" colSpan={6}>
                    {t('analysis.cand.loading')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : candidates === undefined || candidates === null ? (
          <div className="lx-callout lx-callout--neutral" role="status">
            <strong>{t('analysis.cand.noDataTitle')}</strong>
            <div>
              {t('analysis.cand.noData')}
            </div>
          </div>
        ) : candidates.length === 0 ? (
          <div className="lx-callout lx-callout--neutral" role="status">
            <strong>{t('analysis.cand.emptyTitle')}</strong>
            <div>
              {t('analysis.cand.empty')}
            </div>
          </div>
        ) : (
          <div className="lx-scroll">
            <table className="lx-table">
              <thead>
                <tr>
                  <th style={{ width: '80px' }}>Engine</th>
                  <th style={{ width: '130px' }}>Frame</th>
                  <th style={{ width: '90px' }}>{t('analysis.cand.col.family')}</th>
                  <th style={{ width: '120px' }}>{t('analysis.cand.col.anchor')}</th>
                  <th>{t('analysis.cand.col.evidence')}</th>
                  <th style={{ width: '90px' }}>{t('analysis.cand.col.severity')}</th>
                  {reEvaluateRevision && <th style={{ width: '220px' }}>{t('analysis.cand.col.ai')}</th>}
                </tr>
              </thead>
              <tbody>
                {candidates.map((cand, idx) => {
                  const ev = cand.evidence || {};
                  return (
                    <tr key={`${cand.engine}-${cand.frame.cvat_task_id}-${cand.frame.frame_number}-${idx}`}>
                      <td>
                        <span className="lx-badge lx-badge--info">{cand.engine}</span>
                        <div className="lx-cell__sub lx-mono">v{cand.engine_version}</div>
                      </td>
                      <td>
                        <div className="lx-mono">
                          Task #{cand.frame.cvat_task_id}
                        </div>
                        <div className="lx-cell__sub lx-mono">
                          Frame #{cand.frame.frame_number}
                        </div>
                      </td>
                      <td>
                        <span className="lx-mono">{cand.family}</span>
                      </td>
                      <td>
                        <div className="lx-cell__main">{cand.anchor.kind}</div>
                        {cand.anchor.rule_id && (
                          <div className="lx-cell__sub lx-mono">Rule: {cand.anchor.rule_id}</div>
                        )}
                        {cand.anchor.objects.map((object, objectIndex) => (
                          <div
                            key={`${object.namespace}-${object.id}-${objectIndex}`}
                            className="lx-cell__sub lx-mono"
                          >
                            {object.namespace}:{object.id}
                          </div>
                        ))}
                      </td>
                      <td>
                        <div className="lx-stack" style={{ gap: 4 }}>
                          {ev.rule_id && (
                            <div>
                              <strong>{t('analysis.cand.ev.rule')} </strong>
                              <span className="lx-mono">{ev.rule_id}</span>
                            </div>
                          )}
                          {ev.prediction_class && (
                            <div>
                              <strong>{t('analysis.cand.ev.predClass')} </strong>
                              <span className="lx-mono">{ev.prediction_class}</span>
                            </div>
                          )}

                          {ev.prediction_bbox && (
                            <div>
                              <strong>{t('analysis.cand.ev.predBox')} </strong>
                              <span className="lx-mono">
                                [{ev.prediction_bbox.x1}, {ev.prediction_bbox.y1}, {ev.prediction_bbox.x2}, {ev.prediction_bbox.y2}]
                              </span>
                            </div>
                          )}
                          {ev.iou !== undefined && ev.iou !== null && (
                            <div>
                              <strong>{t('analysis.evidence.iouLabel')} </strong>
                              <span className="lx-mono">{(ev.iou as number).toFixed(4)}</span>
                            </div>
                          )}
                          {ev.expected && (
                            <div>
                              <strong>{t('analysis.cand.ev.expected')} </strong>
                              <span>{ev.expected}</span>
                            </div>
                          )}
                          {ev.actual && (
                            <div>
                              <strong>{t('analysis.cand.ev.actual')} </strong>
                              <span>{ev.actual}</span>
                            </div>
                          )}
                          {ev.confidence !== undefined && ev.confidence !== null && (
                            <div>
                              <strong>{t('analysis.cand.ev.confidence')} </strong>
                              <span className="lx-mono">{(ev.confidence as number).toFixed(2)}</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        {cand.severity ? (
                          <span className="lx-badge">{cand.severity}</span>
                        ) : (
                          <span className="lx-subtle">—</span>
                        )}
                      </td>
                      {reEvaluateRevision && (
                        <td>
                          {cand.id !== undefined ? (
                            <AiReEvaluate key={cand.id} candidateId={cand.id} expectedRevision={reEvaluateRevision}
                              latestEvaluationId={cand.latest_evaluation?.id ?? null} />
                          ) : <span className="lx-subtle">—</span>}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <footer className="lx-card__foot">
        <span>
          {t('analysis.cand.foot')}
        </span>
      </footer>
    </section>
  );
}

'use client';

import React from 'react';
import type { components } from '@/lib/api/contract';
import type { AiEvidence } from '@/lib/review/workspace-api';
import { AiReEvaluate } from './AiReEvaluate';
import { useT, type MessageKey, type TFunction } from '@/lib/i18n';

type Evidence = components['schemas']['Evidence'];
type EngineRunStatus = components['schemas']['EngineRunStatus'];

export interface ReviewEvidenceTableProps {
  onEvaluationUpdated?: () => void;
  evidenceList: Evidence[];
  engineStatuses?: EngineRunStatus[];
  currentAnnotationClass?: string;
  /** Evidence AI (classifier/Qwen) của issue từ GET /api/frames/{id}/workspace/ (MBE-01). */
  aiEvidence?: AiEvidence[];
  /** Reviewer, QA Lead, QC Admin, Super Admin trong phạm vi Dataset được đánh giá lại candidate bằng AI. */
  canReEvaluate?: boolean;
}

const AI_SOURCE_LABELS: Record<string, MessageKey> = {
  qwen: 'review.evidence.source.qwen',
  gemini: 'review.evidence.source.gemini',
  classifier: 'review.evidence.source.classifier',
  detector: 'review.evidence.source.detector',
};

const AI_STATUS: Record<string, { label: MessageKey; note: MessageKey }> = {
  pending: { label: 'review.evidence.aiStatus.pending.label', note: 'review.evidence.aiStatus.pending.note' },
  running: { label: 'review.evidence.aiStatus.running.label', note: 'review.evidence.aiStatus.running.note' },
  failed: { label: 'review.evidence.aiStatus.failed.label', note: 'review.evidence.aiStatus.failed.note' },
  cancelled: { label: 'review.evidence.aiStatus.cancelled.label', note: 'review.evidence.aiStatus.cancelled.note' },
};

const REASONS: Record<string, MessageKey> = {
  label_conflict: 'review.evidence.reason.label_conflict',
  detector_no_match: 'review.evidence.reason.detector_no_match',
  classifier_confident: 'review.evidence.reason.classifier_confident',
  low_score: 'review.evidence.reason.low_score',
  unknown: 'review.evidence.reason.unknown',
  classifier_unavailable: 'review.evidence.reason.classifier_unavailable',
  classifier_untrusted: 'review.evidence.reason.classifier_untrusted',
  manual_recheck: 'review.evidence.reason.manual_recheck',
  budget_exhausted: 'review.evidence.reason.budget_exhausted',
  no_reference: 'review.evidence.reason.no_reference',
  disabled: 'review.evidence.reason.disabled',
};

function AiEvidenceCell({ item, annotationClass, t }: { item: AiEvidence; annotationClass?: string; t: TFunction }) {
  const state = AI_STATUS[item.status];
  const checkedLabel = item.status === 'completed' && item.suggestion?.status === 'checked'
    ? item.suggestion.class_name : null;
  return <div className="lx-stack lx-gap-1">
    {state ? <><b>{t(state.label)}</b><span className="lx-subtle">{t(state.note)}</span></>
      : checkedLabel ? <><b>{t('review.evidence.suggestion', { label: checkedLabel })}</b>
        {annotationClass && <span>{checkedLabel === annotationClass ? t('review.evidence.sameClass') : t('review.evidence.differentClass', { label: annotationClass })}</span>}
      </> : <span>{t('review.evidence.noSuggestion')}</span>}
    {item.status === 'completed' && item.suggestion?.rationale && <p>{item.suggestion.rationale}</p>}
    {item.reason_code && REASONS[item.reason_code] && <span className="lx-subtle">{t(REASONS[item.reason_code])}</span>}
    {item.review_required && <span className="lx-badge lx-badge--warning">{t('review.evidence.reviewRequired')}</span>}
    <details><summary>{t('review.evidence.evaluationDetails')}</summary>
      <span className="lx-mono">{item.reason_code || item.status} · #{item.evaluation_id}</span>
    </details>
  </div>;
}

const ENGINE_LABELS: Record<string, MessageKey> = {
  detector: 'review.evidence.engine.detector',
  vlm: 'review.evidence.engine.vlm',
  schema: 'review.evidence.engine.schema',
  geometry: 'review.evidence.engine.geometry',
  duplicate: 'review.evidence.engine.duplicate',
  metric: 'review.evidence.engine.metric',
};

export function ReviewEvidenceTable({
  evidenceList,
  engineStatuses = [],
  currentAnnotationClass,
  aiEvidence = [],
  canReEvaluate = false,
  onEvaluationUpdated,
}: ReviewEvidenceTableProps) {
  const t = useT();
  const engineLabel = (engine: string) => (ENGINE_LABELS[engine] ? t(ENGINE_LABELS[engine]) : engine);
  // A frame-level engine status is separate from the latest assessment of this issue.
  const latest = new Map<string, AiEvidence>();
  for (const item of aiEvidence) {
    const source = item.source === 'vlm' ? 'qwen' : item.source;
    const previous = latest.get(source);
    if (!previous || item.generation > previous.generation ||
      (item.generation === previous.generation && item.evaluation_id > previous.evaluation_id)) latest.set(source, item);
  }
  const reevaluationTargets = new Map<number, AiEvidence>();
  for (const item of latest.values()) {
    if (item.snapshot_revision) reevaluationTargets.set(item.candidate_id, item);
  }
  const percent = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? `${Math.round(value * 100)}%` : null;
  return <div className="lx-stack lx-gap-2">
    <h3 className="lx-h2 lx-h2--sm lx-m-0">{t('review.evidence.modelHeading')}</h3>
    {evidenceList.map((ev, index) => <div key={index} className="lx-stack lx-gap-1">
      <b>{engineLabel(ev.engine)}{ev.prediction_class ? ` · ${ev.prediction_class}` : ''}</b>
      {percent(ev.confidence) && <span>{t('review.evidence.confidence')} <b>{percent(ev.confidence)}</b>.</span>}
      {percent(ev.iou) && <span>{t('review.evidence.iou')} <b>{percent(ev.iou)}</b>.</span>}
      {(percent(ev.confidence) || percent(ev.iou)) && <span className="lx-subtle">{t('review.evidence.notProbability')}</span>}
      {(ev.expected || ev.actual) && <span>{ev.expected && <>{t('review.evidence.expected')} <b>{ev.expected}</b> </>}{ev.actual && <>{t('review.evidence.actual')} <b>{ev.actual}</b></>}</span>}
      <details><summary>{t('review.evidence.technicalDetails', { n: index + 1 })}</summary>
        {typeof ev.confidence === 'number' && Number.isFinite(ev.confidence) && <div>{t('review.evidence.confidenceValue', { value: ev.confidence.toFixed(2) })}</div>}
        {typeof ev.iou === 'number' && Number.isFinite(ev.iou) && <div>{t('review.evidence.iouValue', { value: ev.iou.toFixed(2) })}</div>}
        {ev.rule_id && <div>{t('review.evidence.rule', { rule: ev.rule_id })}</div>}
        {ev.prediction_bbox && <div className="lx-mono">{t('review.evidence.predictionBbox', { x1: ev.prediction_bbox.x1, y1: ev.prediction_bbox.y1, x2: ev.prediction_bbox.x2, y2: ev.prediction_bbox.y2 })}</div>}
      </details>
    </div>)}
    {!evidenceList.length && <p className="lx-subtle">{t('review.evidence.noModelEvidence')}</p>}
    <h3 className="lx-h2 lx-h2--sm">{t('review.evidence.aiHeading')}</h3>
    {!latest.size && <p className="lx-subtle">{t('review.evidence.noAi')}</p>}
    {[...latest.entries()].map(([source, item]) => <div key={source} className="lx-stack lx-gap-2">
      <b>{AI_SOURCE_LABELS[source] ? t(AI_SOURCE_LABELS[source]) : source}</b>
      <AiEvidenceCell item={item} annotationClass={currentAnnotationClass} t={t} />
    </div>)}
    {canReEvaluate && [...reevaluationTargets.values()].map(item => <AiReEvaluate key={item.candidate_id}
      candidateId={item.candidate_id} expectedRevision={item.snapshot_revision} onEvaluationUpdated={onEvaluationUpdated} />)}
    {!!engineStatuses.length && <details>
      <summary>{t('review.evidence.frameWideSummary')}</summary>
      <p className="lx-subtle">{t('review.evidence.frameWideNote')}</p>
      {engineStatuses.map((engine, index) => <p key={index}>
        <b>{engineLabel(engine.engine)}</b>: {engine.status === 'checked' ? t('review.evidence.engineChecked')
          : engine.status === 'failed' ? t('review.evidence.engineFailed') : t('review.evidence.engineNotChecked')}
        {engine.failed_units !== undefined && engine.failed_units > 0 && ` · ${engine.failed_units} ${t('review.evidence.failedUnits')}`}
        {engine.reason && <span> · {REASONS[engine.reason] ? t(REASONS[engine.reason]) : t('review.evidence.reason.fallback')} <code>{engine.reason}</code></span>}
      </p>)}
    </details>}
  </div>;
}

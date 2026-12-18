'use client';

import React, { useState } from 'react';
import type { components } from '@/lib/api/contract';
import { reviewBBox } from '@/lib/review/workspace-api';
import { DEFAULT_LOCALE, makeT, useT, type TFunction } from '@/lib/i18n';
import type { SnapshotAnnotation } from './ReviewCanvas';
import styles from './ReviewIssueAssessment.module.css';

type Issue = components['schemas']['Issue'];
type Frame = components['schemas']['FrameSummary'];
type BBox = components['schemas']['BBox'];

export function isUnmatchedAnnotation(issue: Issue): boolean {
  return String(issue.anchor.kind) === 'annotation_box' ||
    [issue.anchor.rule_id, ...(issue.rule_ids ?? [])].includes('faster-rcnn-unmatched-annotation');
}

/** `t` is optional so existing callers keep the default (Vietnamese) text. */
export function assessmentText(issue: Issue, annotationClass?: string, t: TFunction = makeT(DEFAULT_LOCALE)): string {
  const labels = [...new Set((issue.evidence ?? []).filter(ev => ev.engine === 'detector')
    .map(ev => ev.prediction_class?.trim()).filter((label): label is string => !!label))];
  if (issue.family === 'E2') {
    if (annotationClass && labels.length && labels.every(label => label === annotationClass)) {
      return t('review.assessment.e2Same', { annotation: annotationClass });
    }
    if (annotationClass && labels.length) {
      return t('review.assessment.e2Different', { annotation: annotationClass, labels: labels.join(', ') });
    }
    return t('review.assessment.e2Unknown');
  }
  if (issue.family === 'E1') return issue.origin === 'reviewer'
    ? t('review.assessment.e1Reviewer')
    : t('review.assessment.e1Detector');
  if (isUnmatchedAnnotation(issue)) return t('review.assessment.unmatched');
  if (issue.family === 'E3') return t('review.assessment.e3');
  return t('review.assessment.generic');
}

export function annotationForIssue(issue: Issue, annotations: SnapshotAnnotation[] = []) {
  return annotations.find(annotation => issue.anchor.objects.some(object => {
    const source = annotation.source;
    if (!source) return false;
    const namespace = source.kind === 'shape' ? 'cvat_shape' : source.kind === 'track' ? 'cvat_track' : source.kind;
    return [source.kind, namespace].includes(String(object.namespace)) && String(object.id) === String(source.id);
  }));
}

export function guidelineRuleForIssue(issue: Issue): string | undefined {
  return [...(issue.rule_ids ?? []), issue.anchor.rule_id].find(id => id &&
    !['faster-rcnn-detection', 'faster-rcnn-unmatched-annotation'].includes(id)) ?? undefined;
}

function rotatedBounds(box: BBox, rotation = 0): BBox {
  if (!Number.isFinite(rotation) || !rotation) return box;
  const radians = rotation * Math.PI / 180;
  const cx = (box.x1 + box.x2) / 2;
  const cy = (box.y1 + box.y2) / 2;
  const points = [[box.x1, box.y1], [box.x2, box.y1], [box.x2, box.y2], [box.x1, box.y2]].map(([x, y]) => [
    cx + (x - cx) * Math.cos(radians) - (y - cy) * Math.sin(radians),
    cy + (x - cx) * Math.sin(radians) + (y - cy) * Math.cos(radians),
  ]);
  return { x1: Math.min(...points.map(point => point[0])), y1: Math.min(...points.map(point => point[1])),
    x2: Math.max(...points.map(point => point[0])), y2: Math.max(...points.map(point => point[1])) };
}

function ComparisonCrop({ frame, box, region, title, color, rotation = 0 }: {
  frame: Frame; box: BBox | null; region: BBox; title: string; color: string; rotation?: number;
}) {
  const t = useT();
  const [failed, setFailed] = useState(false);
  if (!frame.image_url || failed) return <p className="lx-subtle">{t('review.assessment.cropFailed')}</p>;
  return <svg className={styles.crop} role="img" aria-label={title}
    viewBox={`${region.x1} ${region.y1} ${region.x2 - region.x1} ${region.y2 - region.y1}`}>
    <image href={frame.image_url} width={frame.width!} height={frame.height!} onError={() => setFailed(true)} />
    {box && <rect x={box.x1} y={box.y1} width={box.x2 - box.x1} height={box.y2 - box.y1}
      transform={`rotate(${Number.isFinite(rotation) ? rotation : 0} ${(box.x1 + box.x2) / 2} ${(box.y1 + box.y2) / 2})`}
      stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" />}
  </svg>;
}

export function ReviewIssueAssessment({ issue, frame, annotation, comparisonAnnotation, currentAnnotationClass }: {
  issue: Issue; frame: Frame; annotation?: SnapshotAnnotation; comparisonAnnotation?: SnapshotAnnotation; currentAnnotationClass?: string;
}) {
  const t = useT();
  const [fullImage, setFullImage] = useState(false);
  const detectorEvidence = (issue.evidence ?? []).filter(ev => ev.engine === 'detector' && ev.prediction_class);
  const prediction = detectorEvidence[0];
  const annotationBox = reviewBBox(annotation?.bbox);
  const predictionBox = reviewBBox(comparisonAnnotation?.bbox ?? prediction?.prediction_bbox);
  const boxes = [annotationBox && rotatedBounds(annotationBox, annotation?.rotation),
    predictionBox && rotatedBounds(predictionBox, comparisonAnnotation?.rotation)].filter((box): box is BBox => !!box);
  const width = frame.width ?? 0;
  const height = frame.height ?? 0;
  const hasDimensions = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0;
  let region: BBox | null = null;
  if (hasDimensions && boxes.length) {
    const x1 = Math.min(...boxes.map(box => box.x1));
    const y1 = Math.min(...boxes.map(box => box.y1));
    const x2 = Math.max(...boxes.map(box => box.x2));
    const y2 = Math.max(...boxes.map(box => box.y2));
    const pad = Math.max(x2 - x1, y2 - y1) * 0.15;
    region = fullImage ? { x1: 0, y1: 0, x2: width, y2: height }
      : { x1: Math.max(0, x1 - pad), y1: Math.max(0, y1 - pad), x2: Math.min(width, x2 + pad), y2: Math.min(height, y2 + pad) };
    if (region.x2 <= region.x1 || region.y2 <= region.y1) region = null;
  }
  const unavailable = (box: BBox | null, subject: string) => !box
    ? t('review.assessment.noRegion', { subject }) : !hasDimensions
      ? t('review.assessment.noDimensions')
      : t('review.assessment.regionInvalid');
  return <section className="lx-stack lx-gap-2" aria-label={t('review.assessment.sectionLabel')}>
    <h2 className="lx-h2">{t('review.assessment.heading')}</h2>
    <p className={styles.explanation}>{assessmentText(issue, currentAnnotationClass, t)}</p>
    <h3 className="lx-h2 lx-h2--sm">{t('review.assessment.compareHeading')}</h3>
    <div className={styles.comparison}>
      <div className={styles.card}>
        <span className="lx-muted">{t('review.assessment.currentAnnotation')}</span>
        <b>{currentAnnotationClass || t('review.assessment.noLabel')}</b>
        {region && annotationBox ? <ComparisonCrop key={frame.image_url} frame={frame} box={annotationBox} region={region} title={t('review.assessment.currentRegion')} color="#f2c14e" rotation={annotation?.rotation} />
          : <p className="lx-subtle">{unavailable(annotationBox, t('review.assessment.subjectAnnotation'))}</p>}
      </div>
      <div className={styles.card}>
        <span className="lx-muted">{comparisonAnnotation ? t('review.assessment.compareAnnotation') : t('review.assessment.detectorSuggestion')}</span>
        <b>{comparisonAnnotation?.label || prediction?.prediction_class || t('review.assessment.noSuggestedLabel')}</b>
        {region && predictionBox ? <ComparisonCrop key={frame.image_url} frame={frame} box={predictionBox} region={region} title={comparisonAnnotation ? t('review.assessment.compareRegion') : t('review.assessment.detectorRegion')} color="#16877e" rotation={comparisonAnnotation?.rotation} />
          : <p className="lx-subtle">{unavailable(predictionBox, t('review.assessment.subjectDetector'))}</p>}
      </div>
    </div>
    {detectorEvidence.length > 1 && <p className="lx-subtle">{t('review.assessment.firstPairOnly')}</p>}
    {region && frame.image_url && <button type="button" className="lx-btn lx-btn--xs" aria-pressed={fullImage} onClick={() => setFullImage(value => !value)}>
      {fullImage ? t('review.assessment.zoomClose') : t('review.assessment.zoomFull')}
    </button>}
  </section>;
}

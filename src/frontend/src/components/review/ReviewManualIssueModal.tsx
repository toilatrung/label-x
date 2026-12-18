'use client';

import React, { useState, useRef, useEffect } from 'react';
import { apiClient } from '@/lib/api/client';
import { readErrorDetail } from '@/lib/api/errors';
import type { components } from '@/lib/api/contract';
import { generateCanonicalUUID } from './ReviewDecisionForm';
import { useT } from '@/lib/i18n';

type Issue = components['schemas']['Issue'];
type IssueFamily = components['schemas']['IssueFamily'];
type BBox = components['schemas']['BBox'];
type ObjectRef = components['schemas']['ObjectRef'];

export interface ReviewManualIssueModalProps {
  frameId: number;
  leaseId: number;
  anchorPolicyVersion?: string | null;
  selectedObject?: ObjectRef | null;
  drawnRegion?: BBox | null;
  frameWidth?: number;
  frameHeight?: number;
  isLeaseExpired?: boolean;
  onClose: () => void;
  onCreated: (newIssue: Issue) => void;
  onLeaseConflict?: () => void;
}

export function ReviewManualIssueModal({
  frameId,
  leaseId,
  anchorPolicyVersion,
  selectedObject,
  drawnRegion,
  frameWidth,
  frameHeight,
  isLeaseExpired = false,
  onClose,
  onCreated,
  onLeaseConflict,
}: ReviewManualIssueModalProps) {
  const t = useT();
  const [family, setFamily] = useState<IssueFamily>('E2');
  const [description, setDescription] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const operationSeqRef = useRef<number>(0);
  const idempotencyKeyRef = useRef<string | null>(null);
  const lastPayloadSignatureRef = useRef<string | null>(null);
  const contextRef = useRef({ frameId, leaseId, isMounted: true });

  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    contextRef.current.isMounted = true;
    return () => {
      isMountedRef.current = false;
      contextRef.current.isMounted = false;
      operationSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (contextRef.current.frameId !== frameId || contextRef.current.leaseId !== leaseId) {
      operationSeqRef.current += 1;
      contextRef.current = { frameId, leaseId, isMounted: true };
    }
  }, [frameId, leaseId]);

  const anchorKind: 'manual_object' | 'manual_region' = selectedObject
    ? 'manual_object'
    : 'manual_region';

  const trimmedPolicy = anchorPolicyVersion?.trim();
  const hasPolicy = Boolean(trimmedPolicy);

  const validateManualInput = (): string | null => {
    if (isLeaseExpired) {
      return t('review.manualIssue.leaseExpired');
    }

    if (!hasPolicy || !trimmedPolicy) {
      return t('review.manualIssue.noPolicy');
    }

    if (description.trim().length > 2000) {
      return t('review.manualIssue.descriptionTooLong');
    }

    if (anchorKind === 'manual_object') {
      if (!selectedObject) {
        return t('review.manualIssue.selectObject');
      }
      if (selectedObject.namespace !== 'cvat_shape') {
        return t('review.manualIssue.onlyCvatShape');
      }
    }

    if (anchorKind === 'manual_region') {
      if (!drawnRegion) {
        return t('review.manualIssue.drawRegion');
      }
      const { x1, y1, x2, y2 } = drawnRegion;
      if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) {
        return t('review.manualIssue.regionNotFinite');
      }
      if (x2 <= x1 || y2 <= y1) {
        return t('review.manualIssue.regionBadSize');
      }
      if (frameWidth && frameHeight) {
        if (x1 < 0 || y1 < 0 || x2 > frameWidth || y2 > frameHeight) {
          return t('review.manualIssue.regionOutOfBounds');
        }
      }
    }

    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const validationErr = validateManualInput();
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setIsSubmitting(true);

    const payloadSignature = `${frameId}:${leaseId}:${family}:${anchorKind}:${selectedObject ? selectedObject.id : ''}:${drawnRegion ? `${drawnRegion.x1},${drawnRegion.y1},${drawnRegion.x2},${drawnRegion.y2}` : ''}:${description.trim()}:${trimmedPolicy}`;

    let idempotencyKey = idempotencyKeyRef.current;
    if (!idempotencyKey || lastPayloadSignatureRef.current !== payloadSignature) {
      try {
        idempotencyKey = generateCanonicalUUID();
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : t('review.manualIssue.uuidFailed'));
        setIsSubmitting(false);
        return;
      }
      idempotencyKeyRef.current = idempotencyKey;
      lastPayloadSignatureRef.current = payloadSignature;
    }

    const opSeq = ++operationSeqRef.current;
    const targetFrameId = frameId;
    const targetLeaseId = leaseId;

    try {
      const { data, error, response } = await apiClient.POST('/api/issues/', {
        params: {
          header: { 'Idempotency-Key': idempotencyKey },
        },
        body: {
          frame_id: targetFrameId,
          lease_id: targetLeaseId,
          family,
          anchor: {
            kind: anchorKind,
            objects: selectedObject ? [selectedObject] : [],
            bbox: drawnRegion ?? undefined,
            policy_version: trimmedPolicy!,
          },
          description: description.trim() || undefined,
        },
      });

      const isCurrentContext = () =>
        isMountedRef.current &&
        contextRef.current.isMounted &&
        opSeq === operationSeqRef.current &&
        contextRef.current.frameId === targetFrameId &&
        contextRef.current.leaseId === targetLeaseId;

      // Context guard: discard if unmounted, generation changed, or frame/lease changed while in flight
      if (!isCurrentContext()) {
        return;
      }

      if (response.status === 409) {
        const detail = readErrorDetail(error);
        if (detail?.code === 'LEASE_CONFLICT') {
          onLeaseConflict?.();
          setErrorMsg(t('review.manualIssue.leaseConflict'));
        } else if (detail?.code === 'ISSUE_EXISTS') {
          setErrorMsg(t('review.manualIssue.issueExists', { message: detail?.message || t('review.manualIssue.issueExistsDefault') }));
        } else if (detail?.code === 'IDEMPOTENCY_KEY_REUSED') {
          setErrorMsg(detail?.message || t('review.manualIssue.keyReused'));
        } else if (detail?.code === 'INVALID_TRANSITION') {
          setErrorMsg(detail?.message || t('review.manualIssue.invalidTransition'));
        } else {
          setErrorMsg(detail?.message || t('review.manualIssue.conflict'));
        }
        return;
      }

      if (response.status === 400) {
        const detail = readErrorDetail(error);
        setErrorMsg(detail?.message || t('review.manualIssue.badRequest'));
        return;
      }

      if (response.status === 403) {
        const detail = readErrorDetail(error);
        setErrorMsg(detail?.message || t('review.manualIssue.forbidden'));
        return;
      }

      if (response.status === 422 || error || !data) {
        const detail = readErrorDetail(error);
        setErrorMsg(detail?.message || t('review.manualIssue.unprocessable'));
        return;
      }

      idempotencyKeyRef.current = null;
      lastPayloadSignatureRef.current = null;
      onCreated(data);
      onClose();
    } catch {
      if (
        isMountedRef.current &&
        contextRef.current.isMounted &&
        opSeq === operationSeqRef.current &&
        contextRef.current.frameId === targetFrameId &&
        contextRef.current.leaseId === targetLeaseId
      ) {
        setErrorMsg(t('review.manualIssue.networkError'));
      }
    } finally {
      if (
        isMountedRef.current &&
        contextRef.current.isMounted &&
        opSeq === operationSeqRef.current &&
        contextRef.current.frameId === targetFrameId &&
        contextRef.current.leaseId === targetLeaseId
      ) {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div
      className="lx-backdrop"
      style={{
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(0,0,0,0.5)',
        zIndex: 50,
      }}
      onClick={onClose}
    >
      <div
        className="lx-card"
        style={{
          width: '460px',
          maxWidth: '90vw',
          background: 'var(--surface)',
          padding: '20px',
        }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="manual-issue-title"
      >
        <h2 id="manual-issue-title" className="lx-h2" style={{ marginBottom: '12px' }}>
          {anchorKind === 'manual_object' ? t('review.manualIssue.titleObject') : t('review.manualIssue.titleRegion')}
        </h2>

        {!hasPolicy && (
          <div className="lx-callout lx-callout--warning" role="alert" style={{ marginBottom: '12px', padding: '8px 12px' }}>
            <span className="lx-callout__text">
              {t('review.manualIssue.policyMissing')}
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="lx-callout" role="alert" style={{ marginBottom: '12px', padding: '8px 12px' }}>
            <span className="lx-callout__text">{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="lx-stack" style={{ gap: '14px' }}>
          <div className="lx-field">
            <span className="lx-label">{t('review.manualIssue.anchorType')}</span>
            <span className="lx-tag lx-tag--ro">
              {anchorKind === 'manual_object'
                ? t('review.manualIssue.anchorObject', { namespace: selectedObject?.namespace, id: selectedObject?.id })
                : t('review.manualIssue.anchorRegion', { x1: drawnRegion?.x1, y1: drawnRegion?.y1, x2: drawnRegion?.x2, y2: drawnRegion?.y2 })}
            </span>
          </div>

          <div className="lx-field">
            <label className="lx-label" htmlFor="manual-family">
              {t('review.manualIssue.familyLabel')}
            </label>
            <select
              id="manual-family"
              className="lx-select"
              value={family}
              onChange={(e) => setFamily(e.target.value as IssueFamily)}
              disabled={isSubmitting || !hasPolicy || isLeaseExpired}
            >
              <option value="E1">{t('review.manualIssue.familyE1')}</option>
              <option value="E2">{t('review.manualIssue.familyE2')}</option>
              <option value="E3">{t('review.manualIssue.familyE3')}</option>
              <option value="structural">{t('review.manualIssue.familyStructural')}</option>
            </select>
          </div>

          <div className="lx-field">
            <label className="lx-label" htmlFor="manual-desc">
              {t('review.manualIssue.descriptionLabel')}
            </label>
            <textarea
              id="manual-desc"
              className="lx-textarea"
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('review.manualIssue.descriptionPlaceholder')}
              disabled={isSubmitting || !hasPolicy || isLeaseExpired}
            />
            <span className="lx-hint" style={{ textAlign: 'right', fontSize: '11px' }}>
              {t('review.manualIssue.charCount', { count: description.length })}
            </span>
          </div>

          <div className="lx-row" style={{ justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
            <button
              type="button"
              className="lx-btn lx-btn--ghost"
              onClick={onClose}
              disabled={isSubmitting}
            >
              {t('review.manualIssue.cancel')}
            </button>
            <button
              type="submit"
              className="lx-btn lx-btn--primary"
              disabled={isSubmitting || !hasPolicy || isLeaseExpired}
            >
              {isSubmitting ? t('review.manualIssue.creating') : t('review.manualIssue.create')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

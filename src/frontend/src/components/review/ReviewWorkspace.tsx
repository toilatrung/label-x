'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { apiClient } from '@/lib/api/client';
import { readErrorDetail, ApiRequestError } from '@/lib/api/errors';
import type { components } from '@/lib/api/contract';
import { useAuth } from '@/lib/auth/auth-context';
import { hasDatasetPermission } from '@/lib/auth/roles';
import { useLeaseManager } from './useLeaseManager';
import { useEffortCollector } from './useEffortCollector';
import { ReviewCanvas } from './ReviewCanvas';
import { ReviewEvidenceTable } from './ReviewEvidenceTable';
import { ReviewIssueAssessment, annotationForIssue, guidelineRuleForIssue, isUnmatchedAnnotation } from './ReviewIssueAssessment';
import { ReviewGuidelineLookup } from './ReviewGuidelineLookup';
import { ReviewDecisionForm, issueStateLabel } from './ReviewDecisionForm';
import { DEFAULT_LOCALE, makeT, translate, useI18n, type MessageKey, type TFunction } from '@/lib/i18n';
import { ReviewManualIssueModal } from './ReviewManualIssueModal';
import { ReviewSimilarCases } from './ReviewSimilarCases';
import { DecisionCaseLookup } from '@/components/escalations/DecisionCaseLookup';
import {
  aiEvidenceForIssue,
  fetchFrameWorkspace,
  workspacePredictions,
  type FrameWorkspace,
} from '@/lib/review/workspace-api';

type Issue = components['schemas']['Issue'];
type Lease = components['schemas']['Lease'];
type LeaseGrant = components['schemas']['LeaseGrant'];
type BBox = components['schemas']['BBox'];
type ObjectRef = components['schemas']['ObjectRef'];

const SEVERITY_LABEL_KEYS: Record<string, MessageKey> = {
  critical: 'review.workspace.severity.critical',
  medium: 'review.workspace.severity.medium',
  minor: 'review.workspace.severity.minor',
};

export interface ReviewWorkspaceProps {
  frameId: number;
  initialLease: Lease | null;
  grant?: LeaseGrant | null;
  snapshotRevision?: string | null;
  anchorPolicyVersion?: string | null;
  runId?: number | null;
  datasetId?: number | null;
  onFrameCompleted?: () => void;
  onPreviousFrame?: () => void;
  onNextFrame?: () => void;
  framePosition?: string;
  navigationPending?: boolean;
  onBackToQueue?: () => void;
  onLeaseUpdated?: (lease: Lease) => void;
  onLeaseConflict?: () => void;
}

/**
 * Resolves verified anchor policy according to T-035 inspection:
 * - Only 'anchor-v1' is supported.
 * - If context prop provided, verifies against 'anchor-v1' and checks against existing issues.
 * - If not provided, inspects existing issues: consistent 'anchor-v1' allows manual issues.
 * - Zero-issue frame or conflicting policy stays unavailable without hardcoded fallback.
 */
export function resolveAnchorPolicy(
  propPolicy: string | null | undefined,
  issues: Issue[],
  t: TFunction = makeT(DEFAULT_LOCALE)
): { policy: string | null; error?: string } {
  const SUPPORTED_POLICY = 'anchor-v1';

  if (propPolicy) {
    const trimmed = propPolicy.trim();
    if (trimmed !== SUPPORTED_POLICY) {
      return {
        policy: null,
        error: t('review.workspace.anchor.unsupported', { policy: trimmed, supported: SUPPORTED_POLICY }),
      };
    }
    if (issues.length > 0) {
      const conflicting = issues.some((i) => i.anchor.policy_version !== trimmed);
      if (conflicting) {
        return {
          policy: null,
          error: t('review.workspace.anchor.contextConflict'),
        };
      }
    }
    return { policy: trimmed };
  }

  // No prop policy provided: inspect existing issues
  if (!issues || issues.length === 0) {
    return {
      policy: null,
      error: t('review.workspace.anchor.noIssues'),
    };
  }

  const firstPolicy = issues[0].anchor.policy_version;
  if (!firstPolicy || firstPolicy !== SUPPORTED_POLICY) {
    return {
      policy: null,
      error: t('review.workspace.anchor.serverPolicy', { policy: firstPolicy || t('review.workspace.anchor.none') }),
    };
  }

  const allMatch = issues.every((i) => i.anchor.policy_version === firstPolicy);
  if (!allMatch) {
    return {
      policy: null,
      error: t('review.workspace.anchor.versionConflict'),
    };
  }

  return { policy: firstPolicy };
}

export function ReviewWorkspace({
  frameId,
  initialLease,
  grant,
  snapshotRevision,
  anchorPolicyVersion,
  runId,
  datasetId,
  onFrameCompleted,
  onPreviousFrame,
  onNextFrame,
  framePosition,
  navigationPending = false,
  onBackToQueue,
  onLeaseUpdated,
  onLeaseConflict,
}: ReviewWorkspaceProps) {
  const { t } = useI18n();
  const { session, datasetId: authDatasetId } = useAuth();
  const effectiveDatasetId = datasetId ?? authDatasetId ?? null;
  const currentUserId = session?.user?.id ?? null;
  const userRoles = session?.roles ?? [];
  const isSuperAdmin = userRoles.some((r) => r.role === 'super_admin');
  const canReEvaluate = hasDatasetPermission(session, effectiveDatasetId,
    (role) => ['reviewer', 'qa_lead', 'qc_admin', 'super_admin'].includes(role));
  const isEligibleRoleForSnapshot = userRoles.some((r) =>
    ['qa_lead', 'qc_admin', 'super_admin'].includes(r.role)
  );

  const [data, setData] = useState<FrameWorkspace | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [forbiddenCode, setForbiddenCode] = useState<string | null>(null);

  const [decisionDirty, setDecisionDirty] = useState(false);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const handleDecisionStateChange = useCallback((dirty: boolean, busy: boolean) => {
    setDecisionDirty(dirty);
    setDecisionBusy(busy);
  }, []);
  const navigateFrame = (navigate?: () => void) => {
    if (!navigate || navigationPending || decisionBusy) return;
    if (decisionDirty && !window.confirm(t('review.workspace.confirm.discard'))) return;
    navigate();
  };

  // Active workspace state
  const [selectedIssueId, setSelectedIssueId] = useState<number | null>(null);
  const [reviewMode, setReviewMode] = useState<'issue' | 'frame'>('issue');
  const [showAnnotations, setShowAnnotations] = useState<boolean>(true);
  const [showPredictions, setShowPredictions] = useState<boolean>(true);

  // Zoom & pan
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Manual issue creation state
  const [manualModalOpen, setManualModalOpen] = useState<boolean>(false);
  const [selectedObjectForManual, setSelectedObjectForManual] = useState<ObjectRef | null>(null);
  const [drawnRegionForManual, setDrawnRegionForManual] = useState<BBox | null>(null);

  // Complete frame state
  const [isCompleting, setIsCompleting] = useState<boolean>(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [undecidedIssueIds, setUndecidedIssueIds] = useState<number[]>([]);
  const [isCompleted, setIsCompleted] = useState<boolean>(false);

  // Dynamic lease conflict invalidation
  const [forcedLeaseInvalidated, setForcedLeaseInvalidated] = useState<boolean>(false);

  // Lease management
  const { lease, isExpired, isHolderMismatch, leaseError, remainingSeconds, renewLease } =
    useLeaseManager({
      frameId,
      initialLease,
      currentUserId,
      enabled: !isCompleted && !forcedLeaseInvalidated && Boolean(initialLease),
      onConflict: () => {
        handleLeaseConflict();
      },
      onLeaseUpdated,
    });

  const isReadOnly = !initialLease;
  const isMutationBlocked = navigationPending || isReadOnly || isExpired || forcedLeaseInvalidated || isCompleted;

  // Real T-036 Effort Collector lifecycle integration
  // Precedence: latest managed renewed lease takes precedence over stale grant prop
  const effectiveFrame = data?.frame ?? grant?.frame ?? null;
  const effectiveLease = lease ?? grant?.lease ?? null;
  const effectiveGrant: LeaseGrant | null =
    effectiveFrame && effectiveLease && effectiveLease.frame_id === effectiveFrame.id
      ? {
          frame: effectiveFrame,
          lease: effectiveLease,
          resumed: grant?.resumed ?? false,
        }
      : null;

  const {
    setActivity,
    decisionSaved,
    completeAfter,
    stopOnLeaseConflict: stopEffortOnLeaseConflict,
    loseLease: loseEffortLease,
  } = useEffortCollector({
    grant: effectiveGrant,
    currentUserId,
    enabled: !isMutationBlocked,
  });

  const handleLeaseConflict = useCallback(
    (serverError?: unknown) => {
      setForcedLeaseInvalidated(true);
      setManualModalOpen(false);
      if (serverError) {
        void stopEffortOnLeaseConflict(serverError);
      } else {
        void loseEffortLease();
      }
      onLeaseConflict?.();
    },
    [loseEffortLease, onLeaseConflict, stopEffortOnLeaseConflict]
  );

  // Track review activity (view_frame vs review_issue)
  useEffect(() => {
    if (reviewMode === 'frame' || selectedIssueId === null) {
      setActivity('view_frame');
    } else {
      setActivity('review_issue');
    }
  }, [reviewMode, selectedIssueId, setActivity]);

  // Snapshot revision resolution
  const [resolvedRevision, setResolvedRevision] = useState<string | null>(
    snapshotRevision?.trim() || null
  );
  const [revisionLoading, setRevisionLoading] = useState<boolean>(false);
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const [revisionNoAccess, setRevisionNoAccess] = useState<boolean>(false);

  const revReqSeq = useRef<number>(0);
  const revAbortCtrlRef = useRef<AbortController | null>(null);
  const reqSeq = useRef<number>(0);
  const abortCtrlRef = useRef<AbortController | null>(null);

  // Reset transient frame state when frameId or authenticated user context changes
  const [prevFrameId, setPrevFrameId] = useState(frameId);
  const [prevUserId, setPrevUserId] = useState(currentUserId);
  if (frameId !== prevFrameId || (prevUserId !== null && currentUserId !== prevUserId)) {
    setPrevFrameId(frameId);
    setPrevUserId(currentUserId);
    setData(null);
    setLoading(currentUserId !== null);
    setErrorMsg(null);
    setForbiddenCode(null);
    setSelectedIssueId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsCompleted(false);
    setForcedLeaseInvalidated(false);
    setCompleteError(null);
    setUndecidedIssueIds([]);
    setManualModalOpen(false);
    setResolvedRevision(snapshotRevision?.trim() || null);
    setRevisionLoading(false);
    setRevisionError(null);
    setRevisionNoAccess(false);
  } else if (prevUserId === null && currentUserId !== null) {
    setPrevUserId(currentUserId);
    setLoading(true);
  }

  const contextRef = useRef({
    frameId,
    leaseId: initialLease?.id ?? null,
    runId: runId ?? null,
    datasetId: effectiveDatasetId,
    currentUserId,
    isMounted: true,
  });
  const generationRef = useRef<number>(0);

  const isMountedRef = useRef<boolean>(true);
  useEffect(() => {
    isMountedRef.current = true;
    contextRef.current.isMounted = true;
    return () => {
      isMountedRef.current = false;
      contextRef.current.isMounted = false;
      generationRef.current += 1;
      if (abortCtrlRef.current) abortCtrlRef.current.abort();
      if (revAbortCtrlRef.current) revAbortCtrlRef.current.abort();
    };
  }, []);

  useEffect(() => {
    const prev = contextRef.current;
    const isSameLeaseId = prev.leaseId === (initialLease?.id ?? null);
    const isUserSwitch = prev.currentUserId !== null && currentUserId !== prev.currentUserId;
    const isMeaningfulChange =
      prev.frameId !== frameId ||
      isUserSwitch ||
      prev.runId !== (runId ?? null) ||
      prev.datasetId !== effectiveDatasetId ||
      !isSameLeaseId;

    if (isMeaningfulChange) {
      generationRef.current += 1;
      if (abortCtrlRef.current) abortCtrlRef.current.abort();
      if (revAbortCtrlRef.current) revAbortCtrlRef.current.abort();
      reqSeq.current += 1;
      revReqSeq.current += 1;

      contextRef.current = {
        frameId,
        leaseId: initialLease?.id ?? null,
        runId: runId ?? null,
        datasetId: effectiveDatasetId,
        currentUserId,
        isMounted: true,
      };
    } else {
      contextRef.current = {
        ...contextRef.current,
        leaseId: initialLease?.id ?? null,
        currentUserId,
      };
    }
  }, [frameId, currentUserId, runId, effectiveDatasetId, initialLease?.id]);

  // Load the frame workspace (MBE-01: superset of FrameIssues + lease/queue/AI evidence)
  // asynchronously from API with cancellation and sequence guard
  const loadFrame = useCallback((targetFrameId: number) => {
    if (abortCtrlRef.current) {
      abortCtrlRef.current.abort();
    }
    const abortCtrl = new AbortController();
    abortCtrlRef.current = abortCtrl;
    const currentReqId = ++reqSeq.current;
    const opGen = generationRef.current;
    const reqUserId = contextRef.current.currentUserId;

    fetchFrameWorkspace(targetFrameId, abortCtrl.signal)
      .then(({ data: frameData, error, response }) => {
        // Discard stale out-of-order response or changed context
        if (
          !contextRef.current.isMounted ||
          opGen !== generationRef.current ||
          currentReqId !== reqSeq.current ||
          contextRef.current.frameId !== targetFrameId ||
          contextRef.current.currentUserId !== reqUserId
        ) {
          return;
        }

        if (response.status === 403) {
          const detail = readErrorDetail(error);
          const code = detail?.code || 'FORBIDDEN';
          setForbiddenCode(code);
          if (code === 'SELF_REVIEW_FORBIDDEN') {
            setErrorMsg(translate('review.workspace.frame.selfReview'));
          } else if (code === 'IDENTITY_MAPPING_MISSING') {
            setErrorMsg(translate('review.workspace.frame.identityMissing'));
          } else if (code === 'OUT_OF_SCOPE') {
            setErrorMsg(translate('review.workspace.frame.outOfScope'));
          } else {
            setErrorMsg(detail?.message || translate('review.workspace.frame.forbidden'));
          }
          setLoading(false);
          return;
        }

        if (error || !frameData) {
          const detail = readErrorDetail(error);
          setErrorMsg(detail?.message || translate('review.workspace.frame.loadFailed'));
          setLoading(false);
          return;
        }

        // Validate frame response id and run binding against queue grant
        if (frameData.frame.id !== targetFrameId) {
          setErrorMsg(translate('review.workspace.frame.idMismatch', { actual: frameData.frame.id, expected: targetFrameId }));
          setLoading(false);
          return;
        }
        if (runId != null && frameData.frame.run_id !== runId) {
          setErrorMsg(translate('review.workspace.frame.runMismatch', { actual: frameData.frame.run_id, expected: runId }));
          setLoading(false);
          return;
        }

        setData(frameData);
        if (frameData.issues && frameData.issues.length > 0) {
          setSelectedIssueId(previous => frameData.issues.some(i => i.id === previous) ? previous : frameData.issues[0].id);
        }
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (
          !contextRef.current.isMounted ||
          abortCtrl.signal.aborted ||
          opGen !== generationRef.current ||
          currentReqId !== reqSeq.current ||
          contextRef.current.frameId !== targetFrameId ||
          contextRef.current.currentUserId !== reqUserId
        ) {
          return;
        }
        setErrorMsg(translate('review.workspace.frame.network', { detail: err instanceof Error ? err.message : translate('review.workspace.net.connection') }));
        setLoading(false);
      });
  }, [runId]);

  const refreshFrame = useCallback(() => loadFrame(frameId), [loadFrame, frameId]);

  useEffect(() => {
    if (currentUserId === null) {
      return;
    }
    loadFrame(frameId);
    return () => {
      if (abortCtrlRef.current) {
        abortCtrlRef.current.abort();
      }
    };
  }, [frameId, currentUserId, loadFrame]);

  // Refresh pending model-2 results without requiring the reviewer to reopen the frame.
  useEffect(() => {
    if (!data?.ai_evidence?.some(item => ['pending', 'running'].includes(item.status))) return;
    const timer = window.setTimeout(() => loadFrame(frameId), 3000);
    return () => window.clearTimeout(timer);
  }, [data, frameId, loadFrame]);

  // Snapshot revision resolution logic for eligible roles
  const boundRunId = runId ?? data?.frame.run_id ?? null;
  // Precedence: verified revision handed over by the caller, then the locked snapshot revision
  // issued by the server in the workspace payload, then run → snapshot lookup (eligible roles).
  const serverRevision =
    data && (runId == null || data.frame.run_id === runId) ? data.snapshot_revision?.trim() || null : null;
  const directRevision = snapshotRevision?.trim() || serverRevision;
  const revContextKey = `${boundRunId}:${isEligibleRoleForSnapshot}:${directRevision || ''}:${effectiveDatasetId}`;
  const [prevRevContextKey, setPrevRevContextKey] = useState(revContextKey);

  if (revContextKey !== prevRevContextKey) {
    setPrevRevContextKey(revContextKey);
    if (directRevision) {
      setResolvedRevision(directRevision);
      setRevisionLoading(false);
      setRevisionError(null);
      setRevisionNoAccess(false);
    } else if (!isEligibleRoleForSnapshot) {
      setResolvedRevision(null);
      setRevisionLoading(false);
      setRevisionError(null);
      setRevisionNoAccess(true);
    } else if (boundRunId) {
      setResolvedRevision(null);
      setRevisionLoading(true);
      setRevisionError(null);
      setRevisionNoAccess(false);
    } else {
      setResolvedRevision(null);
      setRevisionLoading(false);
      setRevisionError(null);
      setRevisionNoAccess(false);
    }
  }

  useEffect(() => {
    if (revAbortCtrlRef.current) {
      revAbortCtrlRef.current.abort();
    }

    if (directRevision || !isEligibleRoleForSnapshot || !boundRunId) {
      return;
    }

    const abortCtrl = new AbortController();
    revAbortCtrlRef.current = abortCtrl;
    const currentSeq = ++revReqSeq.current;
    const opGen = generationRef.current;

    (async () => {
      try {
        const { data: runData, error: runErr } = await apiClient.GET('/api/runs/{id}/', {
          params: { path: { id: boundRunId } },
          signal: abortCtrl.signal,
        });

        if (
          !contextRef.current.isMounted ||
          opGen !== generationRef.current ||
          currentSeq !== revReqSeq.current
        ) {
          return;
        }

        if (runErr || !runData) {
          setRevisionError(translate('review.workspace.rev.runLoadFailed'));
          setRevisionLoading(false);
          return;
        }

        if (runData.id !== boundRunId) {
          setRevisionError(translate('review.workspace.rev.runIdMismatch', { actual: runData.id, expected: boundRunId }));
          setRevisionLoading(false);
          return;
        }

        const snapshotId = runData.snapshot_id;
        if (!snapshotId) {
          setRevisionError(translate('review.workspace.rev.noSnapshotId', { run: boundRunId }));
          setRevisionLoading(false);
          return;
        }

        const { data: snapData, error: snapErr } = await apiClient.GET('/api/snapshots/{id}/', {
          params: { path: { id: snapshotId } },
          signal: abortCtrl.signal,
        });

        if (
          !contextRef.current.isMounted ||
          opGen !== generationRef.current ||
          currentSeq !== revReqSeq.current
        ) {
          return;
        }

        if (snapErr || !snapData) {
          setRevisionError(translate('review.workspace.rev.snapLoadFailed', { id: snapshotId }));
          setRevisionLoading(false);
          return;
        }

        if (snapData.id !== snapshotId) {
          setRevisionError(translate('review.workspace.rev.snapIdMismatch', { actual: snapData.id, expected: snapshotId }));
          setRevisionLoading(false);
          return;
        }

        if (effectiveDatasetId !== null && snapData.dataset_id !== effectiveDatasetId) {
          setRevisionError(translate('review.workspace.rev.datasetMismatch', { snapshot: snapshotId, actual: snapData.dataset_id, expected: effectiveDatasetId }));
          setRevisionLoading(false);
          return;
        }

        if (snapData.status !== 'locked') {
          setRevisionError(translate('review.workspace.rev.notLocked', { id: snapshotId, status: snapData.status }));
          setRevisionLoading(false);
          return;
        }

        const revHash = snapData.revision_hash?.trim();
        if (!revHash) {
          setRevisionError(translate('review.workspace.rev.noHash', { id: snapshotId }));
          setRevisionLoading(false);
          return;
        }

        setResolvedRevision(revHash);
        setRevisionLoading(false);
      } catch (err: unknown) {
        if (
          !contextRef.current.isMounted ||
          abortCtrl.signal.aborted ||
          opGen !== generationRef.current ||
          currentSeq !== revReqSeq.current
        ) {
          return;
        }
        setRevisionError(translate('review.workspace.rev.network', { detail: err instanceof Error ? err.message : translate('review.workspace.net.generic') }));
        setRevisionLoading(false);
      }
    })();

    return () => {
      if (revAbortCtrlRef.current) {
        revAbortCtrlRef.current.abort();
      }
    };
  }, [directRevision, isEligibleRoleForSnapshot, boundRunId, effectiveDatasetId]);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setErrorMsg(null);
    setForbiddenCode(null);
    loadFrame(frameId);
  }, [frameId, loadFrame]);

  // Complete frame action
  const handleCompleteFrame = async () => {
    if (!lease || isMutationBlocked) {
      setCompleteError(t('review.workspace.complete.invalidState'));
      return;
    }

    const targetFrameId = frameId;
    const targetLeaseId = lease.id;
    const opGen = generationRef.current;

    setIsCompleting(true);
    setCompleteError(null);
    setUndecidedIssueIds([]);

    const isCurrentContext = () =>
      contextRef.current.isMounted &&
      opGen === generationRef.current &&
      contextRef.current.frameId === targetFrameId &&
      contextRef.current.leaseId === targetLeaseId;

    try {
      const { data: resData, error, response } = await apiClient.POST('/api/frames/{id}/complete/', {
        params: { path: { id: targetFrameId } },
        body: { lease_id: targetLeaseId },
      });

      // Context guard: discard if frame or lease changed while complete was in flight
      if (!isCurrentContext()) {
        return;
      }

      if (response.status === 422) {
        const detail = readErrorDetail(error);
        const undecided = (detail?.details?.undecided_issue_ids as number[] | undefined) ?? [];
        setUndecidedIssueIds(undecided);
        setCompleteError(
          detail?.message ||
            (undecided.length > 0
              ? t('review.workspace.complete.undecided', { count: undecided.length })
              : t('review.workspace.complete.undecidedSome'))
        );
        return;
      }

      if (response.status === 409) {
        const detail = readErrorDetail(error);
        if (detail?.code === 'LEASE_CONFLICT') {
          const apiErr = new ApiRequestError(409, error, response.headers);
          handleLeaseConflict(apiErr);
          setCompleteError(t('review.workspace.complete.leaseConflict'));
        } else {
          setCompleteError(detail?.message || t('review.workspace.complete.conflict'));
        }
        return;
      }

      if (error || !resData) {
        const detail = readErrorDetail(error);
        setCompleteError(detail?.message || t('review.workspace.complete.serverError'));
        return;
      }

      await completeAfter(Promise.resolve(resData));
      if (!isCurrentContext()) return;
      setIsCompleted(true);
      onFrameCompleted?.();
    } catch {
      if (isCurrentContext()) {
        setCompleteError(t('review.workspace.complete.network'));
      }
    } finally {
      if (isCurrentContext()) {
        setIsCompleting(false);
      }
    }
  };

  const handleDecisionSaved = (updatedIssue: Issue, rawDecision?: components['schemas']['IssueDecision']) => {
    if (rawDecision) {
      decisionSaved(rawDecision);
    }
    setData((prev) => {
      if (!prev || prev.frame.id !== frameId) return prev;
      return {
        ...prev,
        issues: prev.issues.map((i) => (i.id === updatedIssue.id ? updatedIssue : i)),
      };
    });
  };

  const handleManualIssueCreated = (newIssue: Issue) => {
    setData((prev) => {
      if (!prev || prev.frame.id !== frameId) return prev;
      return {
        ...prev,
        issues: [...prev.issues, newIssue],
      };
    });
    setSelectedIssueId(newIssue.id);
    setReviewMode('issue');
  };

  if (loading) {
    return (
      <div className="lx-card lx-card__body lx-state--center">
        <p className="lx-muted">{t('review.workspace.loading')}</p>
      </div>
    );
  }

  if (forbiddenCode || errorMsg) {
    return (
      <div className="lx-callout lx-callout--spaced" role="alert">
        <span className="lx-callout__text">
          <b>{t('review.workspace.blocked.title', { code: forbiddenCode || t('review.workspace.blocked.errorCode') })}</b> {errorMsg}
        </span>
        <div className="lx-row lx-mt-3">
          {!forbiddenCode && (
            <button onClick={retryLoad} className="lx-btn">
              {t('review.workspace.retry')}
            </button>
          )}
          {onBackToQueue ? (
            <button type="button" onClick={onBackToQueue} className="lx-btn">
              {t('review.workspace.backToList')}
            </button>
          ) : (
            <Link href="/review" className="lx-btn">
              {t('review.workspace.backToList')}
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="lx-callout lx-callout--spaced" role="alert">
        <span className="lx-callout__text">{t('review.workspace.notFound')}</span>
        <button onClick={retryLoad} className="lx-btn lx-mt-3">
          {t('review.workspace.retry')}
        </button>
      </div>
    );
  }

  const issues = data.issues;
  const currentIssueIndex = issues.findIndex((i) => i.id === selectedIssueId);
  const activeIssue = currentIssueIndex >= 0 ? issues[currentIssueIndex] : issues[0] ?? null;
  const activeAnnotation = activeIssue ? annotationForIssue(activeIssue, data.annotations) : undefined;
  const comparisonAnnotation = activeIssue?.family === 'E3' && !isUnmatchedAnnotation(activeIssue)
    ? annotationForIssue(activeIssue, data.annotations?.filter(annotation => annotation.id !== activeAnnotation?.id)) : undefined;
  const currentAnnotationClass = activeAnnotation?.label || activeIssue?.evidence?.[0]?.actual || undefined;
  const totalIssues = issues.length;

  // Genuine approved CVAT link only; no localhost fallback
  const cvatDeepLink = data.frame.cvat_deep_link || null;

  // Resolve anchor policy
  const { policy: effectivePolicy, error: policyError } = resolveAnchorPolicy(
    anchorPolicyVersion ?? data.anchor_policy_version,
    data.anchor_policy_version ? issues.filter(issue => issue.origin === 'reviewer') : issues,
    t
  );
  const revisionUnavailableReason = revisionNoAccess ? t('review.workspace.rev.noReadAccess') : null;

  return (
    <div className="lx-stack lx-gap-4">
      {/* Read-Only Notice if accessed without LeaseGrant handoff */}
      {isReadOnly && (
        <div className="lx-callout lx-callout--info lx-callout--neutral" role="status">
          <span className="lx-callout__text lx-text-ink">
            <b>{t('review.workspace.readonly.label')}</b> {t('review.workspace.readonly.body')}
            {data.lease && currentUserId !== null && data.lease.holder_user_id === currentUserId
              ? t('review.workspace.readonly.heldByMe')
              : data.lease
                ? t('review.workspace.readonly.heldByOther')
                : ''}
          </span>
        </div>
      )}

      {/* Lease Status Banner if expired or holder mismatch */}
      {!isReadOnly && (isExpired || isHolderMismatch || leaseError || forcedLeaseInvalidated) && (
        <div className="lx-callout lx-callout--warning" role="alert">
          <span className="lx-callout__text lx-text-warning">
            <b>{t('review.workspace.lease.warnLabel')}</b> {leaseError || t('review.workspace.lease.conflictDefault')} {t('review.workspace.lease.lockedNote')}
          </span>
          <button onClick={renewLease} className="lx-btn lx-btn--sm lx-ml-3">
            {t('review.workspace.lease.renew')}
          </button>
        </div>
      )}

      {/* Frame Completion Banner */}
      {isCompleted && (
        <div className="lx-callout lx-callout--info lx-callout--success" role="status">
          <span className="lx-callout__text lx-text-success">
            {t('review.workspace.complete.done')}
          </span>
          <Link href="/review" className="lx-btn lx-btn--sm lx-ml-3">
            {t('review.workspace.page.backToQueue')}
          </Link>
        </div>
      )}

      {/* Complete Error & Undecided Issues Navigation */}
      {completeError && (
        <div className="lx-callout" role="alert">
          <span className="lx-callout__text">{completeError}</span>
          {undecidedIssueIds.length > 0 && (
            <div className="lx-row lx-gap-2 lx-mt-2">
              <span className="lx-subtle lx-text-12">{t('review.workspace.complete.gotoUndecided')}</span>
              {undecidedIssueIds.map((uId) => (
                <button
                  key={`undecided-${uId}`}
                  className="lx-btn lx-btn--sm"
                  onClick={() => setSelectedIssueId(uId)}
                >
                  {t('review.workspace.issueNumber', { id: uId })}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Workspace Main Grid */}
      <div className="lx-ws lx-ws--reference">
        <div className="lx-ws__main">
          {/* Stage Viewport */}
          <section className="lx-stage" aria-label={t('review.workspace.stage.aria')}>
            {/* Stage Controls Bar */}
            <div className="lx-stage__bar">
              {/* Mode switch */}
              <div className="lx-segment" role="group" aria-label={t('review.workspace.mode.aria')}>
                <button
                  type="button"
                  aria-pressed={reviewMode === 'issue'}
                  onClick={() => setReviewMode('issue')}
                >
                  {t('review.workspace.mode.issue')}
                </button>
                <button
                  type="button"
                  aria-pressed={reviewMode === 'frame'}
                  onClick={() => setReviewMode('frame')}
                >
                  {t('review.workspace.mode.frame')}
                </button>
              </div>

              {/* Frame metadata */}
              <span>
                {t('review.workspace.meta.frame')} <b className="lx-num">{String(data.frame.frame_key.frame_number).padStart(5, '0')}</b> · {t('review.workspace.meta.task', { id: data.frame.frame_key.cvat_task_id })}{runId != null ? ` · ${t('review.workspace.meta.run', { id: runId })}` : ''}
              </span>

              {/* Lease countdown & manual renew while valid (follow-up-22) */}
              {lease && !isExpired && !forcedLeaseInvalidated && (
                <span className="lx-row lx-gap-2 lx-items-center">
                  <span className={`lx-subtle ${remainingSeconds < 60 ? 'lx-text-warning' : 'lx-stage__muted'}`}>
                    · {t('review.workspace.lease.remaining', { time: `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}` })}
                  </span>
                  <button
                    type="button"
                    onClick={renewLease}
                    className="lx-btn lx-btn--ghost lx-btn--sm lx-btn--xs"
                    title={t('review.workspace.lease.renewTitle')}
                  >
                    {t('review.workspace.lease.renew')}
                  </button>
                </span>
              )}

              <span className="lx-grow" />

              {/* Layer Checkboxes */}
              <label className="lx-check">
                <input
                  type="checkbox"
                  checked={showAnnotations}
                  onChange={(e) => setShowAnnotations(e.target.checked)}
                />
                <span>{t('review.workspace.layer.annotations')}</span>
              </label>
              <label className="lx-check">
                <input
                  type="checkbox"
                  checked={showPredictions}
                  onChange={(e) => setShowPredictions(e.target.checked)}
                />
                <span>{t('review.workspace.layer.predictions')}</span>
              </label>

              {/* Zoom controls */}
              <div className="lx-row lx-gap-1">
                <button
                  type="button"
                  className="lx-ghostbtn"
                  onClick={() => setZoom((z) => Math.min(5, Number((z + 0.25).toFixed(2))))}
                  title={t('review.workspace.zoom.in')}
                >
                  +
                </button>
                <span className="lx-stage__zoom">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  className="lx-ghostbtn"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  title={t('review.workspace.zoom.out')}
                >
                  -
                </button>
                <button
                  type="button"
                  className="lx-ghostbtn"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  title={t('review.workspace.zoom.resetTitle')}
                >
                  {t('review.workspace.zoom.reset')}
                </button>
              </div>

              {/* CVAT Deep Link (read-only, genuine only) */}
              {cvatDeepLink ? (
                <a
                  href={cvatDeepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="lx-ghostbtn lx-link--plain"
                >
                  {t('review.workspace.cvat.open')}
                </a>
              ) : (
                <span className="lx-subtle lx-text-11">
                  {t('review.workspace.cvat.unavailable')}
                </span>
              )}
            </div>

            {/* Interactive Canvas View */}
            <div className="lx-stage__view lx-stage__view--flush">
              <ReviewCanvas
                frame={data.frame}
                issues={issues}
                snapshotAnnotations={data.annotations}
                predictions={workspacePredictions(data)}
                selectedIssueId={selectedIssueId}
                onSelectIssue={(id) => setSelectedIssueId(id)}
                reviewMode={reviewMode}
                showAnnotations={showAnnotations}
                showPredictions={showPredictions}
                zoom={zoom}
                pan={pan}
                onZoomChange={setZoom}
                onPanChange={setPan}
                onSelectObjectForManualIssue={(obj) => {
                  if (isMutationBlocked || !effectivePolicy) return;
                  setSelectedObjectForManual(obj);
                  setDrawnRegionForManual(null);
                  setManualModalOpen(true);
                }}
                onCreateRegionManualIssue={(bbox) => {
                  if (isMutationBlocked || !effectivePolicy) return;
                  setSelectedObjectForManual(null);
                  setDrawnRegionForManual(bbox);
                  setManualModalOpen(true);
                }}
              />
            </div>

            {/* Stage Bottom Bar */}
            <div className="lx-stage__bar lx-stage__bar--foot">
              {/* Frame navigation uses an atomic server lease handoff. */}
              <button
                type="button"
                className="lx-ghostbtn"
                disabled={!onPreviousFrame || navigationPending || decisionBusy || isCompleting || manualModalOpen}
                onClick={() => navigateFrame(onPreviousFrame)}
                title={t('review.workspace.nav.prevFrameTitle')}
              >
                {t('review.workspace.nav.prevFrame')}
              </button>
              <button
                type="button"
                className="lx-ghostbtn"
                disabled={!onNextFrame || navigationPending || decisionBusy || isCompleting || manualModalOpen}
                onClick={() => navigateFrame(onNextFrame)}
                title={t('review.workspace.nav.nextFrameTitle')}
              >
                {t('review.workspace.nav.nextFrame')}
              </button>
              {framePosition && <span className="lx-subtle" aria-live="polite">{t('review.workspace.nav.framePosition', { position: framePosition })}</span>}
              {navigationPending && <span role="status">{t('review.workspace.nav.switching')}</span>}

              <span className="lx-subtle lx-ws__sep">|</span>

              {/* In-frame issue navigation */}
              <button
                type="button"
                className="lx-ghostbtn"
                disabled={currentIssueIndex <= 0}
                onClick={() => {
                  if (currentIssueIndex > 0) setSelectedIssueId(issues[currentIssueIndex - 1].id);
                }}
                title={t('review.workspace.nav.prevIssueTitle')}
              >
                {t('review.workspace.nav.prevIssue')}
              </button>
              <button
                type="button"
                className="lx-ghostbtn"
                disabled={currentIssueIndex >= issues.length - 1}
                onClick={() => {
                  if (currentIssueIndex < issues.length - 1) setSelectedIssueId(issues[currentIssueIndex + 1].id);
                }}
                title={t('review.workspace.nav.nextIssueTitle')}
              >
                {t('review.workspace.nav.nextIssue')}
              </button>

              <span className="lx-grow" />

              {reviewMode === 'frame' ? (
                <span>
                  {effectivePolicy
                    ? t('review.workspace.hint.manual')
                    : (policyError || t('review.workspace.hint.manualLocked'))}
                </span>
              ) : (
                <span>{t('review.workspace.hint.legend')}</span>
              )}
            </div>
          </section>

          <section className="lx-ws__review" aria-label={t('review.workspace.review.aria')}>
            {activeIssue && (
              <ReviewDecisionForm
                issue={activeIssue}
                lease={lease}
                currentUserId={currentUserId}
                snapshotRevision={resolvedRevision}
                revisionUnavailableReason={revisionUnavailableReason || revisionError}
                revisionLoading={revisionLoading}
                isLeaseExpired={isMutationBlocked || navigationPending}
                isSuperAdmin={isSuperAdmin}
                onDecisionSaved={handleDecisionSaved}
                onFormStateChange={handleDecisionStateChange}
                onLeaseConflict={handleLeaseConflict}
                onNextIssue={() => {
                  if (currentIssueIndex < issues.length - 1) setSelectedIssueId(issues[currentIssueIndex + 1].id);
                }}
                onPrevIssue={() => {
                  if (currentIssueIndex > 0) setSelectedIssueId(issues[currentIssueIndex - 1].id);
                }}
                hasPrev={currentIssueIndex > 0}
                hasNext={currentIssueIndex < issues.length - 1}
              />
            )}
            {/* Complete Frame Action Footer */}
            <div className="lx-ws__foot">
              <button
                type="button"
                className="lx-btn lx-btn--primary lx-btn--fill"
                disabled={isCompleting || isMutationBlocked || navigationPending || decisionBusy}
                onClick={handleCompleteFrame}
              >
                {isCompleting ? t('review.workspace.complete.busy') : t('review.workspace.complete.button')}
              </button>
            </div>
          </section>
        </div>

        {/* Aside Panel */}
        <aside className="lx-ws__panel" aria-label={t('review.workspace.panel.aria')}>
          {activeIssue ? (
            <>
              {/* Issue Header Section */}
              <div className="lx-ws__sec">
                <div className="lx-row lx-row--between lx-items-center">
                  <span>
                    <b className="lx-mono">QC-{String(activeIssue.id).padStart(5, '0')}</b>
                    <span className="lx-hint"> · {t('review.workspace.panel.position', { index: currentIssueIndex + 1, total: totalIssues })}</span>
                  </span>
                  <div className="lx-row lx-gap-2">
                    {activeIssue.severity && (
                      <span
                        className={`lx-badge ${
                          activeIssue.severity === 'critical'
                            ? 'lx-badge--danger'
                            : activeIssue.severity === 'medium'
                              ? 'lx-badge--warning'
                              : 'lx-badge--info'
                        }`}
                      >
                        {SEVERITY_LABEL_KEYS[activeIssue.severity] ? t(SEVERITY_LABEL_KEYS[activeIssue.severity]) : activeIssue.severity}
                      </span>
                    )}
                    <span className="lx-badge">
                      {issueStateLabel(t, activeIssue.state)}
                    </span>
                  </div>
                </div>

                <h2 className="lx-h2">
                  {activeIssue.family === 'E1'
                    ? t('review.workspace.panel.titleE1')
                    : activeIssue.family === 'E2'
                      ? t('review.workspace.panel.titleE2')
                      : activeIssue.family === 'E3'
                        ? (isUnmatchedAnnotation(activeIssue) ? t('review.workspace.panel.titleE3Unmatched') : t('review.workspace.panel.titleE3'))
                        : t('review.workspace.panel.titleStructural')}
                </h2>

                <ReviewIssueAssessment key={activeIssue.id} issue={activeIssue} frame={data.frame}
                  annotation={activeAnnotation} comparisonAnnotation={comparisonAnnotation} currentAnnotationClass={currentAnnotationClass} />
                <details>
                  <summary>{t('review.workspace.panel.techSummary')}</summary>
                <dl className="lx-kv">
                  <dt>{t('review.workspace.panel.frameObject')}</dt>
                  <dd>
                    {String(data.frame.frame_key.frame_number).padStart(5, '0')} · {activeIssue.anchor.objects?.[0]?.id ?? 'N/A'}
                  </dd>
                  <dt>{t('review.workspace.panel.annotation')}</dt>
                  <dd>{currentAnnotationClass || t('review.workspace.panel.noLabel')}</dd>
                  <dt>{t('review.workspace.panel.source')}</dt>
                  <dd>
                    {activeIssue.origin === 'engine' ? t('review.workspace.panel.sourceEngine') : t('review.workspace.panel.sourceReviewer')}
                    {resolvedRevision ? (
                      <span> · {t('review.workspace.panel.revision')} <span className="lx-mono">{resolvedRevision.slice(0, 7)}</span></span>
                    ) : ''}
                  </dd>
                  <dt>{t('review.workspace.panel.anchorKind')}</dt>
                  <dd>{activeIssue.anchor.kind}</dd>
                  <dt>{t('review.workspace.panel.ruleIds')}</dt>
                  <dd>{activeIssue.rule_ids?.join(', ') || activeIssue.anchor.rule_id || t('review.workspace.panel.unlinked')}</dd>
                </dl>
                </details>
              </div>

              {/* Evidence Section */}
              <div className="lx-ws__sec">
                <ReviewEvidenceTable
                  evidenceList={activeIssue.evidence || []}
                  engineStatuses={data.engines || []}
                  currentAnnotationClass={currentAnnotationClass}
                  aiEvidence={aiEvidenceForIssue(data.ai_evidence, activeIssue.id)}
                  canReEvaluate={canReEvaluate}
                  onEvaluationUpdated={refreshFrame}
                />

                <ReviewGuidelineLookup
                  ruleId={guidelineRuleForIssue(activeIssue)}
                  guidelineVersion={data.guideline_version}
                />

                {activeIssue.links && activeIssue.links.length > 0 && (
                  <details>
                    <summary className="lx-ws__summary">{t('review.workspace.panel.related', { count: activeIssue.links.length })}</summary>
                    <div className="lx-mt-2">
                      {activeIssue.links.map((link, idx) => (
                        <p key={`link-${idx}`} className="lx-muted lx-ws__note--tight">
                          {t('review.workspace.issueNumber', { id: link.issue_id })} · {link.kind === 'recurrence_of' ? t('review.workspace.panel.recurrence') : t('review.workspace.panel.suggestedRecurrence')}
                          {link.run_id != null ? ` · ${t('review.workspace.meta.run', { id: link.run_id })}` : ''}
                        </p>
                      ))}
                    </div>
                  </details>
                )}

              </div>

              <div className="lx-ws__sec">
                <details>
                  <summary>{t('review.workspace.panel.more')}</summary>
                  <ReviewSimilarCases issueId={activeIssue.id} />
                  <div className="lx-mt-3">
                    <DecisionCaseLookup initialIssueId={activeIssue.id} compact />
                  </div>
                </details>
              </div>

            </>
          ) : (
            <div className="lx-ws__sec lx-state--center">
              <p className="lx-muted">{t('review.workspace.panel.noIssues')}</p>
              {effectivePolicy && !isMutationBlocked ? (
                <button
                  type="button"
                  className="lx-btn lx-btn--primary"
                  onClick={() => {
                    setReviewMode('frame');
                    setManualModalOpen(true);
                  }}
                >
                  {t('review.workspace.panel.createManual')}
                </button>
              ) : (
                <p className="lx-subtle lx-text-12">
                  {policyError || t('review.workspace.panel.manualLocked')}
                </p>
              )}
            </div>
          )}

        </aside>
      </div>

      {/* Manual Issue Creation Modal */}
      {manualModalOpen && lease && effectivePolicy && (
        <ReviewManualIssueModal
          frameId={frameId}
          leaseId={lease.id}
          anchorPolicyVersion={effectivePolicy}
          selectedObject={selectedObjectForManual}
          drawnRegion={drawnRegionForManual}
          frameWidth={data.frame.width ?? undefined}
          frameHeight={data.frame.height ?? undefined}
          isLeaseExpired={isMutationBlocked || navigationPending}
          onClose={() => setManualModalOpen(false)}
          onCreated={handleManualIssueCreated}
          onLeaseConflict={handleLeaseConflict}
        />
      )}
    </div>
  );
}

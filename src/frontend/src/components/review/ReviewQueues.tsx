'use client';

import React, { useState, useTransition, useRef, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth/auth-context';
import {
  getRunDetails,
  getRunRanking,
  getQueueSummary,
  claimNextFrame,
  renewLease,
  cursorFrom,
} from '@/lib/review/api';
import type { RankingPriority } from '@/lib/review/api';
import type {
  QueueName,
  IssueFamily,
  IssueOrigin,
  FrameReviewState,
  RankedFrame,
  LeaseGrant,
  ReviewQueueFilters,
} from '@/lib/review/types';
import { ReviewDatasetPicker } from './ReviewDatasetPicker';
import { ReviewWorkspace } from './ReviewWorkspace';
import { CvatJobsPanel } from './CvatJobsPanel';
import { Icon } from '@/components/ui/Icon';
import { readInspectionSession, writeInspectionSession } from '@/lib/review/inspection-session';
import { ApiRequestError, errorMessage } from '@/lib/api/errors';
import { useI18n, type MessageKey, type TFunction } from '@/lib/i18n';

/** Bộ lọc gửi lên GET /api/runs/{id}/ranking/: family/origin/review_state + q, priority (MBE-02). */
type QueueFilters = ReviewQueueFilters & { q?: string; priority?: RankingPriority };

const FAMILY_LABELS: Record<IssueFamily, MessageKey> = {
  E1: 'review.queues.family.E1',
  E2: 'review.queues.family.E2',
  E3: 'review.queues.family.E3',
  structural: 'review.queues.family.structural',
};

const PRIORITY_LABELS: Record<RankingPriority, MessageKey> = {
  suspected: 'review.queues.priority.suspected',
  unassessed: 'review.queues.priority.unassessed',
  no_suspicions: 'review.queues.priority.no_suspicions',
};

const REVIEW_STATE_LABELS: Record<FrameReviewState, MessageKey> = {
  unreviewed: 'review.queues.state.unreviewed',
  in_review: 'review.queues.state.in_review',
  incomplete: 'review.queues.state.incomplete',
  reviewed: 'review.queues.state.reviewed',
  awaiting_followup: 'review.queues.state.awaiting_followup',
  completed: 'review.queues.state.completed',
};

type FrameClaim = number | undefined | { frameId: number; previousLeaseId: number };
const requestedFrameId = (request: FrameClaim) => typeof request === 'object' ? request.frameId : request;
const SEARCH_DEBOUNCE_MS = 300;

function frameTitle(frame: Pick<RankedFrame, 'frame_key'>, t: TFunction) {
  return t('review.queues.frameTitle', { task: frame.frame_key.cvat_task_id, frame: frame.frame_key.frame_number });
}

/** Ảnh thu nhỏ từ thumbnail_url (URL ký sẵn của kho ảnh); thiếu hoặc lỗi tải thì hiện ô trống. */
function RankedFrameThumb({ frame }: { frame: RankedFrame }) {
  const { t } = useI18n();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = frame.thumbnail_url;
  if (!url || failedUrl === url) {
    return (
      <span className="lx-review-thumb lx-review-thumb--empty" role="img" aria-label={t('review.queues.thumb.none', { title: frameTitle(frame, t) })}>
        <Icon name="image" className="lx-review-icon" />
      </span>
    );
  }
  return (
    <span className="lx-review-thumb">
      {/* URL ký sẵn từ kho ảnh, đổi theo phiên: không qua tối ưu ảnh của next/image */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={t('review.queues.thumb.alt', { title: frameTitle(frame, t) })} width={203} height={92} loading="lazy" onError={() => setFailedUrl(url)} />
    </span>
  );
}

export interface ReviewQueuesProps {
  resumeWorkspace?: boolean;
  initialGrant?: LeaseGrant;
  onWorkspaceStateChange?: (state: {
    isOpen: boolean;
    frameId?: number;
    runId?: number | null;
    leaseId?: number;
    taskCvatId?: number;
  }) => void;
}

export function ReviewQueues({ onWorkspaceStateChange, resumeWorkspace = false, initialGrant }: ReviewQueuesProps = {}) {
  const { t, formatDateTime, formatTime } = useI18n();
  const { datasetId, session } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [, startTransition] = useTransition();

  const [resumeHint] = useState(() => resumeWorkspace && session?.user.id && datasetId
    ? readInspectionSession(session.user.id, datasetId) : null);

  // Run ID selection: URL is the source of truth, bound to the dataset context
  const runParam = initialGrant ? String(initialGrant.frame.run_id) : searchParams.get('run');
  const parsedRunId =
    runParam && /^\d+$/.test(runParam.trim()) && Number(runParam) > 0
      ? Number(runParam)
      : resumeHint?.runId ?? null;

  // Track dataset binding and selected run
  const [boundDatasetId, setBoundDatasetId] = useState<number | null>(datasetId);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(parsedRunId);
  const [runInput, setRunInput] = useState<string>(parsedRunId ? String(parsedRunId) : '');
  const [prevRunParam, setPrevRunParam] = useState(runParam);

  // Queue tab selection: 'risk' vs 'random'
  const [activeQueue, setActiveQueue] = useState<QueueName>(initialGrant?.queue ?? resumeHint?.queue ?? 'risk');

  // Server filters
  const [filters, setFilters] = useState<QueueFilters>({});

  // Pagination cursor
  const [cursor, setCursor] = useState<string | null>(null);
  // Ô tìm kiếm: giữ giá trị gõ, chỉ gửi q lên server sau SEARCH_DEBOUNCE_MS
  const [searchInput, setSearchInput] = useState('');
  const appliedSearchRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    const value = searchInput.trim() || undefined;
    // Initial mount must not reset a cursor selected before the debounce expires.
    if (value === appliedSearchRef.current) return;
    const timer = setTimeout(() => {
      appliedSearchRef.current = value;
      setFilters((prev) => (prev.q === value ? prev : { ...prev, q: value }));
      setCursor((prev) => (prev === null ? prev : null));
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);


  // Active Lease Grant state (from claim or resume)
  const [activeGrant, setActiveGrant] = useState<LeaseGrant | null>(initialGrant ?? null);
  const [claimStatus204, setClaimStatus204] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<{ message: string; code?: string; handoff?: boolean } | null>(null);
  // Server trả lease đang giữ thay vì frame vừa chọn (mỗi reviewer giữ tối đa một lease)
  const [claimNotice, setClaimNotice] = useState<string | null>(null);
  const [renewMessage, setRenewMessage] = useState<string | null>(null);
  const [isLeaseConflict, setIsLeaseConflict] = useState<boolean>(false);
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState<boolean>(!!initialGrant);

  // Pure tick state for lease countdown to avoid impure Date.now() during render
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // User context tracking: reset workspace and active lease if reviewer changes
  const currentUserId = session?.user?.id ?? null;
  const [boundUserId, setBoundUserId] = useState<number | null>(currentUserId);
  if (boundUserId !== currentUserId) {
    setBoundUserId(currentUserId);
    setIsWorkspaceOpen(false);
    setActiveGrant(null);
  }

  // Track whether initial page-load dataset binding has completed
  const [hasInitializedDataset, setHasInitializedDataset] = useState(Boolean(datasetId));

  // Synchronous state adjustment during render when datasetId or URL run changes
  // Follows official React pattern: "Adjusting some state when a prop changes"
  // (https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes)
  const isGenuineDatasetChange = boundDatasetId !== null && datasetId !== boundDatasetId;
  if (isGenuineDatasetChange) {
    setBoundDatasetId(datasetId);
    setSelectedRunId(null);
    setRunInput('');
    setActiveGrant(null);
    setClaimStatus204(false);
    setClaimError(null);
    setClaimNotice(null);
    setRenewMessage(null);
    setIsLeaseConflict(false);
    setCursor(null);
    setIsWorkspaceOpen(false);
  } else if (!hasInitializedDataset && datasetId !== null) {
    // Initial dataset resolution at page load: bind initial dataset and deep-linked run
    setHasInitializedDataset(true);
    setBoundDatasetId(datasetId);
    if (parsedRunId) {
      setSelectedRunId(parsedRunId);
      setRunInput(String(parsedRunId));
    }
  } else if (boundDatasetId === null && datasetId !== null) {
    // Dataset chosen after being unselected: do NOT resurrect old run from stale URL param
    setBoundDatasetId(datasetId);
    setSelectedRunId(null);
    setRunInput('');
    setIsWorkspaceOpen(false);
  } else if (runParam !== prevRunParam) {
    setPrevRunParam(runParam);
    setIsWorkspaceOpen(false);
    setActiveGrant(null);
    if (boundDatasetId === datasetId && datasetId !== null) {
      if (parsedRunId) {
        setSelectedRunId(parsedRunId);
        setRunInput(String(parsedRunId));
      } else {
        setSelectedRunId(null);
        setRunInput('');
      }
    }
  }

  // Effective run ID: immediately null on dataset change until a run is chosen for the new dataset
  const effectiveRunId = isGenuineDatasetChange ? null : selectedRunId;

  const selectionScope = `${datasetId}:${effectiveRunId}:${currentUserId}:${activeQueue}`;
  const [selection, setSelection] = useState<{ scope: string; frames: RankedFrame[] }>({ scope: '', frames: [] });
  const [inspection, setInspection] = useState<{ scope: string; frames: RankedFrame[] }>({ scope: '', frames: [] });
  const [completedInspections, setCompletedInspections] = useState<Record<number, LeaseGrant>>({});
  const heldLeaseRef = useRef<number | undefined>(initialGrant?.lease.id);
  if (selection.scope !== selectionScope) {
    setSelection({ scope: selectionScope, frames: [] });
    setInspection({ scope: selectionScope, frames: resumeHint?.runId === effectiveRunId && resumeHint.queue === activeQueue ? resumeHint.frames : [] });
    setCompletedInspections({});
  }
  useEffect(() => { heldLeaseRef.current = initialGrant?.lease.id; }, [datasetId, effectiveRunId, currentUserId, initialGrant?.lease.id]);
  const selectedFrames = selection.scope === selectionScope ? selection.frames : [];
  const savedInspectionFrames = useMemo(() => inspection.scope === selectionScope ? inspection.frames : [], [inspection, selectionScope]);
  const isCompletedInspection = Object.values(completedInspections).some(grant => grant.frame.id === activeGrant?.frame.id);
  const canSelectFrame = useCallback((frame: RankedFrame) =>
    ['unreviewed', 'incomplete', 'in_review'].includes(frame.review_state) &&
    (frame.lease_holder_user_id === null || frame.lease_holder_user_id === currentUserId), [currentUserId]);
  const setFrameSelection = (frames: RankedFrame[]) => setSelection({ scope: selectionScope, frames });
  const startInspection = (frames: RankedFrame[], firstId: number) => {
    setCompletedInspections({});
    setInspection({ scope: selectionScope, frames: [...frames].sort((a, b) => a.rank - b.rank) });
    claimMutation.mutate(heldLeaseRef.current ? { frameId: firstId, previousLeaseId: heldLeaseRef.current } : firstId);
  };

  // Safe side effect: clean up URL ?run parameter when dataset has changed or run is unselected
  useEffect(() => {
    if (selectedRunId === null && runParam) {
      startTransition(() => {
        router.replace('/review');
      });
    }
  }, [selectedRunId, runParam, router]);

  // Ref tracking latest context for mutation guards, updated during commit phase
  const contextRef = useRef({ datasetId, activeRunId: effectiveRunId, currentUserId, activeQueue });
  useEffect(() => {
    contextRef.current = { datasetId, activeRunId: effectiveRunId, currentUserId, activeQueue };
  }, [datasetId, effectiveRunId, currentUserId, activeQueue]);

  useEffect(() => {
    onWorkspaceStateChange?.({
      isOpen: isWorkspaceOpen && Boolean(activeGrant && effectiveRunId),
      frameId: activeGrant?.frame.id,
      runId: effectiveRunId,
      leaseId: isCompletedInspection ? undefined : activeGrant?.lease.id,
      taskCvatId: activeGrant?.frame.frame_key.cvat_task_id,
    });
  }, [isWorkspaceOpen, activeGrant, effectiveRunId, isCompletedInspection, onWorkspaceStateChange]);

  // Reset pagination cursor when queue or filters change
  const handleQueueChange = (queue: QueueName) => {
    setIsWorkspaceOpen(false);
    setActiveGrant(null);
    setClaimError(null);
    setClaimNotice(null);
    setActiveQueue(queue);
    setCursor(null);
  };

  const handleFilterChange = (newFilters: Partial<QueueFilters>) => {
    setFilters((prev) => ({ ...prev, ...newFilters }));
    setCursor(null);
  };

  const handleResetFilters = () => {
    appliedSearchRef.current = undefined;
    setFilters({});
    setSearchInput('');
    setCursor(null);
  };

  const hasFilters = Boolean(
    filters.family || filters.origin || filters.review_state || filters.priority || filters.q || searchInput.trim()
  );

  const handleRunSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = runInput.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (parsed > 0) {
        setCursor(null);
        setSelectedRunId(parsed);
        setBoundDatasetId(datasetId);
        setActiveGrant(null);
        setIsWorkspaceOpen(false);
        startTransition(() => {
          router.push(`/review?run=${parsed}`);
        });
      }
    }
  };

  // 1. Fetch Run details to confirm run existence.
  // Note: In OpenAPI M-03, QCRun schema does not include dataset_id. Reviewer role cannot call
  // GET /api/runs/ (list) or GET /api/snapshots/{id}/. Therefore, the UI cannot independently verify
  // that the run belongs to the currently selected dataset; backend RBAC (HasRoleAndDatasetScope)
  // remains the sole authority for scoping and access control.
  const runQuery = useQuery({
    queryKey: ['review', 'run', datasetId, effectiveRunId],
    queryFn: ({ signal }) => getRunDetails(effectiveRunId!, signal),
    enabled: Boolean(effectiveRunId && effectiveRunId > 0 && datasetId),
    refetchInterval: query => ['queued', 'running'].includes(query.state.data?.status ?? '') ? 5000 : false,
  });

  const runInProgress = runQuery.data?.status === 'queued' || runQuery.data?.status === 'running';
  const runWithoutRanking = runQuery.isSuccess && !runInProgress && runQuery.data.score_version !== 'score_v0';
  const queueDataEnabled = Boolean(
    datasetId &&
      effectiveRunId &&
      effectiveRunId > 0 &&
      runQuery.isSuccess &&
      !runInProgress &&
      !runWithoutRanking &&
      (session?.identity_mapping.status === 'mapped' || session?.roles.some(r => r.role === 'super_admin' && r.dataset_id === null))
  );

  // 2. Fetch Ranking data for active queue & filters.
  // Rankings are persisted when the run ends; do not request them while it is in progress.
  const rankingQuery = useQuery({
    queryKey: [
      'review',
      'ranking',
      datasetId,
      effectiveRunId,
      activeQueue,
      filters.family,
      filters.origin,
      filters.review_state,
      filters.q,
      filters.priority,
      cursor,
    ],
    queryFn: ({ signal }) =>
      getRunRanking(effectiveRunId!, {
        queue: activeQueue,
        family: filters.family,
        origin: filters.origin,
        review_state: filters.review_state,
        q: filters.q,
        priority: filters.priority,
        cursor,
        signal,
      }),
    enabled: queueDataEnabled,
  });

  // 2b. Tổng và số đếm theo trạng thái của từng hàng đợi (GET /api/queues/{name}/, MBE-02)
  const riskSummaryQuery = useQuery({
    queryKey: ['review', 'summary', datasetId, effectiveRunId, 'risk'],
    queryFn: ({ signal }) => getQueueSummary('risk', effectiveRunId!, signal),
    enabled: queueDataEnabled,
  });
  const randomSummaryQuery = useQuery({
    queryKey: ['review', 'summary', datasetId, effectiveRunId, 'random'],
    queryFn: ({ signal }) => getQueueSummary('random', effectiveRunId!, signal),
    enabled: queueDataEnabled,
  });
  const activeSummary = activeQueue === 'risk' ? riskSummaryQuery : randomSummaryQuery;
  const priorityCounts = rankingQuery.data?.priority_counts;
  const priorityTotal = priorityCounts
    ? priorityCounts.suspected + priorityCounts.unassessed + priorityCounts.no_suspicions : undefined;

  const invalidateQueueData = (targetDatasetId: number | null, targetRunId: number | null) => {
    queryClient.invalidateQueries({ queryKey: ['review', 'ranking', targetDatasetId, targetRunId] });
    queryClient.invalidateQueries({ queryKey: ['review', 'summary', targetDatasetId, targetRunId] });
  };

  const inspectionFrames = useMemo(() => savedInspectionFrames.length ? savedInspectionFrames
    : resumeWorkspace ? (rankingQuery.data?.results ?? []).filter(canSelectFrame) : [], [savedInspectionFrames, resumeWorkspace, rankingQuery.data, canSelectFrame]);

  // 3. Mutation for Claim Next Frame
  // Biến truyền vào: frame_id khi bấm "Bắt đầu kiểm tra" trên một ảnh; undefined = frame kế tiếp.
  const claimMutation = useMutation({
    onMutate: (request: FrameClaim) => {
      const frameId = requestedFrameId(request);
      setClaimStatus204(false);
      setClaimError(null);
      setClaimNotice(null);
      setRenewMessage(null);
      setIsLeaseConflict(false);
      return {
        targetDatasetId: datasetId,
        targetRunId: effectiveRunId,
        targetUserId: currentUserId,
        targetQueue: activeQueue,
        requestedFrameId: frameId,
        requestedFrameKey: [...savedInspectionFrames, ...selectedFrames, ...(rankingQuery.data?.results ?? [])].find((frame) => frame.frame_id === frameId)?.frame_key,
      };
    },
    mutationFn: async (request: FrameClaim) => {
      return claimNextFrame(activeQueue, effectiveRunId!, undefined, requestedFrameId(request),
        typeof request === 'object' ? request.previousLeaseId : undefined);
    },
    onSuccess: (result, _variables, context) => {
      // Discard if context switched while mutation was pending
      if (
        contextRef.current.activeRunId !== context?.targetRunId ||
        contextRef.current.datasetId !== context?.targetDatasetId ||
        contextRef.current.currentUserId !== context?.targetUserId ||
        contextRef.current.activeQueue !== context?.targetQueue
      ) {
        return;
      }
      if (result.status === 204) {
        heldLeaseRef.current = undefined;
        setClaimStatus204(true);
        return;
      }
      const { grant } = result;
      heldLeaseRef.current = grant.lease.id;
      setActiveGrant(grant);
      invalidateQueueData(context.targetDatasetId, context.targetRunId);
      if (context.requestedFrameId === undefined && !resumeWorkspace) {
        setInspection({ scope: selectionScope, frames: (rankingQuery.data?.results ?? []).filter(canSelectFrame) });
        return;
      }
      // Ranking frame_id identifies a SnapshotFrame; the grant identifies a FrameReview.
      // Match the source image and run instead of comparing IDs from different tables.
      if (
        grant.frame.run_id !== context.targetRunId ||
        (context.requestedFrameId !== undefined && (!context.requestedFrameKey ||
        grant.frame.frame_key.cvat_task_id !== context.requestedFrameKey.cvat_task_id ||
        grant.frame.frame_key.frame_number !== context.requestedFrameKey.frame_number))
      ) {
        // A fresh queue page may not know the caller already holds a lease. Use the
        // server-verified grant for one explicit handoff to the image they selected.
        if (grant.resumed && context.requestedFrameId !== undefined && context.requestedFrameKey
          && typeof _variables !== 'object'
          && grant.lease.holder_user_id === context.targetUserId
          && grant.lease.frame_id === grant.frame.id
          && new Date(grant.lease.expires_at).getTime() > now) {
          claimMutation.mutate({ frameId: context.requestedFrameId, previousLeaseId: grant.lease.id });
          return;
        }
        setClaimNotice(
          t('review.queues.claim.holding', {
            title: frameTitle(grant.frame, t),
            id: grant.frame.id,
            runSuffix: grant.frame.run_id !== context.targetRunId ? t('review.queues.claim.runSuffix', { run: grant.frame.run_id }) : '',
          })
        );
        return;
      }
      // Nhận đúng frame đã chọn: mở thẳng màn kiểm tra như thiết kế (ReviewQueues → ReviewWorkspace)
      const expiresAt = new Date(grant.lease.expires_at).getTime();
      if (
        grant.lease.holder_user_id === context.targetUserId &&
        grant.lease.frame_id === grant.frame.id &&
        grant.frame.run_id === context.targetRunId &&
        Number.isFinite(expiresAt) &&
        expiresAt > now
      ) {
        setIsWorkspaceOpen(true);
      }
    },
    onError: (err: unknown, _variables, context) => {
      // Discard if context switched while mutation was pending
      if (
        contextRef.current.activeRunId !== context?.targetRunId ||
        contextRef.current.datasetId !== context?.targetDatasetId ||
        contextRef.current.currentUserId !== context?.targetUserId ||
        contextRef.current.activeQueue !== context?.targetQueue
      ) {
        return;
      }
      if (err instanceof ApiRequestError) {
        if ((err.detail?.code === 'LEASE_CONFLICT' || err.status === 409) && typeof _variables !== 'object') {
          setIsLeaseConflict(true);
        }
        setClaimError({
          message: typeof _variables === 'object' && err.status === 409
            ? (err.detail?.message || t('review.queues.err.handoff'))
            : err.detail?.code === 'IDENTITY_MAPPING_MISSING'
            ? t('review.queues.err.identity')
            : err.message,
          code: err.detail?.code,
          handoff: typeof _variables === 'object',
        });
      } else {
        setClaimError({
          message: errorMessage(err),
        });
      }
    },
  });

  // 4. Mutation for Renew Lease
  const renewMutation = useMutation({
    onMutate: () => {
      return {
        targetDatasetId: datasetId,
        targetRunId: effectiveRunId,
        targetUserId: currentUserId,
      };
    },
    mutationFn: async (leaseId: number) => {
      return renewLease(leaseId);
    },
    onSuccess: (lease, _variables, context) => {
      // Discard if context switched while mutation was pending
      if (
        contextRef.current.activeRunId !== context?.targetRunId ||
        contextRef.current.datasetId !== context?.targetDatasetId ||
        contextRef.current.currentUserId !== context?.targetUserId
      ) {
        return;
      }
      setActiveGrant((prev) => (prev ? { ...prev, lease } : null));
      setRenewMessage(t('review.queues.renew.success', { time: formatTime(lease.expires_at) }));
    },
    onError: (err: unknown, _variables, context) => {
      // Discard if context switched while mutation was pending
      if (
        contextRef.current.activeRunId !== context?.targetRunId ||
        contextRef.current.datasetId !== context?.targetDatasetId ||
        contextRef.current.currentUserId !== context?.targetUserId
      ) {
        return;
      }
      if (err instanceof ApiRequestError) {
        if (err.detail?.code === 'LEASE_CONFLICT' || err.status === 409) {
          setIsLeaseConflict(true);
        }
        setClaimError({
          message: err.message,
          code: err.detail?.code,
        });
      } else {
        setClaimError({
          message: errorMessage(err),
        });
      }
    },
  });

  const handleReloadServerState = () => {
    heldLeaseRef.current = undefined;
    setIsWorkspaceOpen(false);
    setIsLeaseConflict(false);
    setActiveGrant(null);
    setClaimError(null);
    setClaimNotice(null);
    setRenewMessage(null);
    setClaimStatus204(false);
    queryClient.invalidateQueries({ queryKey: ['review', 'run', datasetId, effectiveRunId] });
    invalidateQueueData(datasetId, effectiveRunId);
  };

  const isMatchingHolder = Boolean(
    activeGrant && currentUserId !== null && activeGrant.lease.holder_user_id === currentUserId
  );
  const leaseExpiresAtMs = activeGrant ? new Date(activeGrant.lease.expires_at).getTime() : NaN;
  const isLeaseExpiryFinite = Number.isFinite(leaseExpiresAtMs);
  const isLeaseExpired = !isLeaseExpiryFinite || leaseExpiresAtMs <= now;
  const isFrameRunMatching = Boolean(
    activeGrant && effectiveRunId !== null && activeGrant.frame.run_id === effectiveRunId
  );
  const isLeaseFrameMatching = Boolean(
    activeGrant && activeGrant.lease.frame_id === activeGrant.frame.id
  );
  const canOpenWorkspace = Boolean(
    activeGrant &&
      effectiveRunId &&
      (isCompletedInspection || (isMatchingHolder &&
      isFrameRunMatching &&
      isLeaseFrameMatching &&
      isLeaseExpiryFinite &&
      !isLeaseExpired &&
      !isLeaseConflict))
  );

  const inspectionIndex = activeGrant ? inspectionFrames.findIndex(frame =>
    frame.frame_key.cvat_task_id === activeGrant.frame.frame_key.cvat_task_id &&
    frame.frame_key.frame_number === activeGrant.frame.frame_key.frame_number) : -1;
  const navigateInspection = (offset: number) => {
    const target = inspectionFrames[inspectionIndex + offset];
    if (!activeGrant || !target || claimMutation.isPending) return;
    const completed = completedInspections[target.frame_id];
    if (completed) {
      setActiveGrant(completed);
      return;
    }
    claimMutation.mutate(heldLeaseRef.current
      ? { frameId: target.frame_id, previousLeaseId: heldLeaseRef.current }
      : target.frame_id);
  };
  const visibleSelectable = (rankingQuery.data?.results ?? []).filter(canSelectFrame);
  const allVisibleSelected = visibleSelectable.length > 0 && visibleSelectable.every(frame => selectedFrames.some(selected => selected.frame_id === frame.frame_id));

  useEffect(() => {
    if (!activeGrant || !currentUserId || !datasetId || !effectiveRunId || !isFrameRunMatching) return;
    const frames = inspectionFrames.length ? inspectionFrames : (rankingQuery.data?.results ?? []).filter(canSelectFrame);
    const current = frames.find(frame => frame.frame_key.cvat_task_id === activeGrant.frame.frame_key.cvat_task_id
      && frame.frame_key.frame_number === activeGrant.frame.frame_key.frame_number);
    writeInspectionSession(currentUserId, datasetId, { runId: effectiveRunId, queue: activeQueue,
      frames, currentFrameId: current?.frame_id });
  }, [activeGrant, currentUserId, datasetId, effectiveRunId, isFrameRunMatching, activeQueue, inspectionFrames, rankingQuery.data, canSelectFrame]);

  const nextCursor = cursorFrom(rankingQuery.data?.next);
  const prevCursor = cursorFrom(rankingQuery.data?.previous);

  return (
    <div className="lx-stack">
      {/* Context Bar / Controls */}
      <div className="lx-card lx-card--compact lx-stack">
        <div className="lx-cols lx-review-controls">
          <div className="lx-review-controls__dataset">
            <ReviewDatasetPicker
              onChange={() => {
                setCursor(null);
              }}
            />
          </div>

          <form onSubmit={handleRunSubmit} className="lx-review-controls__run">
            <div className="lx-field">
              <label htmlFor="review-run-id" className="lx-label">
                {t('review.queues.run.idLabel')}
              </label>
              <input
                id="review-run-id"
                className="lx-input"
                type="number"
                min={1}
                placeholder={t('review.queues.run.idPlaceholder')}
                value={runInput}
                onChange={(e) => setRunInput(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="lx-btn lx-btn--primary"
              disabled={!runInput || Number(runInput) <= 0}
            >
              {t('review.queues.run.load')}
            </button>
          </form>
        </div>

        {/* Dataset validation notices */}
        {!datasetId && (
          <div role="status" className="lx-callout lx-callout--info">
            <div className="lx-callout__text">
              {t('review.queues.notice.selectDataset')}
            </div>
          </div>
        )}

        {datasetId && !effectiveRunId && (
          <div role="status" className="lx-callout lx-callout--info">
            <div className="lx-callout__text">
              {t('review.queues.notice.enterRun')}
            </div>
          </div>
        )}

        {runQuery.isError && effectiveRunId && (
          <div role="alert" className="lx-callout">
            <div className="lx-callout__text">
              {t('review.queues.run.loadError', { id: effectiveRunId, error: errorMessage(runQuery.error) })}
            </div>
            <button type="button" className="lx-btn lx-btn--sm" onClick={() => runQuery.refetch()}>
              {t('review.queues.retry')}
            </button>
          </div>
        )}
      </div>

      <CvatJobsPanel />

      {runQuery.data?.engines.filter(engine => (engine.failed_units ?? 0) > 0 || engine.status === 'failed' || engine.status === 'partial').map(engine => (
        <div key={engine.engine} role="alert" className="lx-callout lx-callout--warning">
          {t('review.queues.engine.failed', { engine: engine.engine, count: engine.failed_units ?? 0 })}
        </div>
      ))}

      {/* Claim / Active Lease Context Banner */}
      {activeGrant && effectiveRunId && !isCompletedInspection && (
        <section
          className={`lx-card ${isLeaseConflict ? 'lx-card--lease-conflict' : 'lx-card--lease'}`}
          aria-label={t('review.queues.lease.aria')}
        >
          <div
            className={`lx-card__head ${isLeaseConflict ? 'lx-card__head--lease-conflict' : 'lx-card__head--lease'}`}
          >
            <div className="lx-row">
              <strong>{t('review.queues.lease.title')}</strong>
              {activeGrant.resumed && (
                <span className="lx-badge lx-badge--warning">
                  {t('review.queues.lease.resumed')}
                </span>
              )}
              {isLeaseConflict && (
                <span className="lx-badge lx-badge--danger">
                  {t('review.queues.lease.conflict')}
                </span>
              )}
            </div>
            <span className="lx-mono">{t('review.queues.lease.no', { id: activeGrant.lease.id })}</span>
          </div>
          <div className="lx-card__body lx-stack">
            <div className="lx-grid lx-grid--3">
              <div>
                <span className="lx-subtle">{t('review.queues.lease.frameKey')}</span>{' '}
                <strong>{frameTitle(activeGrant.frame, t)}</strong>
                <div className="lx-subtle lx-mono">{t('review.queues.lease.frameId', { id: activeGrant.frame.id })}</div>
              </div>
              <div>
                <span className="lx-subtle">{t('review.queues.lease.expiresAt')}</span>{' '}
                <strong className="lx-num">
                  {formatDateTime(activeGrant.lease.expires_at)}
                </strong>
                <div className="lx-subtle">
                  {t('review.queues.lease.holder', { id: activeGrant.lease.holder_user_id })}
                </div>
              </div>
              <div>
                <span className="lx-subtle">{t('review.queues.lease.reviewState')}</span>{' '}
                <span className="lx-badge lx-badge--info">
                  {activeGrant.frame.review_state}
                </span>
              </div>
            </div>

            {renewMessage && (
              <div role="status" className="lx-callout lx-callout--info">
                <div className="lx-callout__text">{renewMessage}</div>
              </div>
            )}

            <div className="lx-row lx-row--between">
              <div className="lx-row">
                {activeGrant.frame.cvat_deep_link && !isLeaseConflict && (
                  <a
                    href={activeGrant.frame.cvat_deep_link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="lx-btn lx-btn--sm"
                  >
                    {t('review.queues.lease.openCvat')}
                  </a>
                )}
                <button
                  type="button"
                  className="lx-btn lx-btn--sm"
                  onClick={() => renewMutation.mutate(activeGrant.lease.id)}
                  disabled={renewMutation.isPending || isLeaseConflict || isWorkspaceOpen}
                  title={isWorkspaceOpen ? t('review.queues.lease.renewTip') : undefined}
                >
                  {renewMutation.isPending ? t('review.queues.lease.renewing') : t('review.queues.lease.renew')}
                </button>
                {canOpenWorkspace && !isWorkspaceOpen && (
                  <button
                    type="button"
                    className="lx-btn lx-btn--sm lx-btn--primary"
                    onClick={() => setIsWorkspaceOpen(true)}
                  >
                    {t('review.queues.lease.enterWorkspace')}
                  </button>
                )}
                {isLeaseConflict && (
                  <button
                    type="button"
                    className="lx-btn lx-btn--sm lx-btn--primary"
                    onClick={handleReloadServerState}
                  >
                    {t('review.queues.lease.reload')}
                  </button>
                )}
              </div>
              <span className="lx-hint">
                {t('review.queues.lease.ready')}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* Server trả lease đang giữ thay vì frame vừa chọn */}
      {claimNotice && (
        <div role="status" className="lx-callout lx-callout--info" aria-label={t('review.queues.claim.noticeAria')}>
          <div className="lx-callout__text">{claimNotice}</div>
        </div>
      )}

      {/* Claim 204 Status Notification */}
      {claimStatus204 && (
        <div role="status" className="lx-callout lx-callout--info" aria-label={t('review.queues.claim.emptyAria')}>
          <div className="lx-callout__text">
            <strong>{t('review.queues.claim.empty')}</strong>
          </div>
        </div>
      )}

      {/* Claim Error Notification */}
      {claimError && (
        <div role="alert" className="lx-callout" aria-label={t('review.queues.claim.errorAria')}>
          <div className="lx-callout__text">
            <strong>{t('review.queues.claim.errorPrefix')}</strong> {claimError.message}
            {claimError.code && (
              <span className="lx-badge lx-badge--danger">
                {claimError.code}
              </span>
            )}
            {claimError.code === 'LEASE_CONFLICT' && (
              <div className="lx-mt-1">
                <p className="lx-review-note">
                  {claimError.handoff
                    ? t('review.queues.claim.handoffHint')
                    : t('review.queues.claim.conflictHint')}
                </p>
                <button
                  type="button"
                  className="lx-btn lx-btn--sm"
                  onClick={handleReloadServerState}
                >
                  {t('review.queues.lease.reload')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Review Workspace inline view or Review Queues Panel */}
      {isWorkspaceOpen && activeGrant && effectiveRunId ? (
        <section className="lx-stack lx-stack--4" aria-label={t('review.queues.ws.aria')}>
          <div className="lx-row lx-row--between lx-row--center">
            <button
              type="button"
              className="lx-btn"
              onClick={() => setIsWorkspaceOpen(false)}
            >
              {t('review.queues.ws.back')}
            </button>
            <div className="lx-row lx-row--center">
              <span className="lx-badge lx-badge--info">
                {t('review.queues.ws.frameBadge', { id: activeGrant.frame.id })}
              </span>
              <span className="lx-mono lx-subtle">
                {isCompletedInspection ? t('review.queues.ws.viewOnly') : t('review.queues.lease.no', { id: activeGrant.lease.id })}
              </span>
            </div>
          </div>
          <ReviewWorkspace
            key={`${activeGrant.frame.id}:${activeGrant.lease.id}`}
            onPreviousFrame={inspectionIndex > 0 ? () => navigateInspection(-1) : undefined}
            onNextFrame={inspectionIndex >= 0 && inspectionIndex < inspectionFrames.length - 1 ? () => navigateInspection(1) : undefined}
            framePosition={inspectionIndex >= 0 ? `${inspectionIndex + 1}/${inspectionFrames.length}` : undefined}
            navigationPending={claimMutation.isPending}
            frameId={activeGrant.frame.id}
            initialLease={isCompletedInspection ? null : activeGrant.lease}
            grant={isCompletedInspection ? null : activeGrant}
            runId={effectiveRunId}
            datasetId={datasetId}
            onBackToQueue={() => setIsWorkspaceOpen(false)}
            onLeaseUpdated={(updatedLease) => {
              if (
                contextRef.current.datasetId !== datasetId ||
                contextRef.current.activeRunId !== effectiveRunId ||
                contextRef.current.currentUserId !== currentUserId
              ) {
                return;
              }
              setActiveGrant((prev) => {
                if (
                  !prev ||
                  prev.frame.id !== activeGrant.frame.id ||
                  prev.lease.id !== updatedLease.id
                ) {
                  return prev;
                }
                return { ...prev, lease: updatedLease };
              });
            }}
            onLeaseConflict={() => {
              if (
                contextRef.current.datasetId !== datasetId ||
                contextRef.current.activeRunId !== effectiveRunId ||
                contextRef.current.currentUserId !== currentUserId
              ) {
                return;
              }
              setIsLeaseConflict(true);
            }}
            onFrameCompleted={() => {
              if (
                contextRef.current.datasetId !== datasetId ||
                contextRef.current.activeRunId !== effectiveRunId ||
                contextRef.current.currentUserId !== currentUserId ||
                contextRef.current.activeQueue !== activeQueue
              ) {
                return;
              }
              heldLeaseRef.current = undefined;
              if (inspectionIndex >= 0) {
                const completedId = inspectionFrames[inspectionIndex].frame_id;
                setCompletedInspections(previous => ({ ...previous, [completedId]: activeGrant }));
                setFrameSelection(selectedFrames.filter(frame => frame.frame_id !== completedId));
              }
              invalidateQueueData(datasetId, effectiveRunId);
              const next = inspectionFrames[inspectionIndex + 1];
              if (inspectionIndex >= 0 && next) {
                claimMutation.mutate(next.frame_id);
              } else {
                setIsWorkspaceOpen(false);
                setActiveGrant(null);
              }
            }}
          />
        </section>
      ) : (
        !datasetId || !effectiveRunId ? (
          <section className="lx-review-queue" aria-label={t('review.queues.list.aria')}>
            <div className="lx-card__head"><strong>{t('review.queues.list.title')}</strong></div>
            <div className="lx-review-empty">
              <p>{t('review.queues.list.noQueue')}</p>
            </div>
          </section>
        ) : runQuery.isPending ? (
          <section className="lx-review-queue" aria-label={t('review.queues.list.aria')}>
            <div className="lx-card__body lx-muted" role="status">{t('review.queues.list.loadingRun', { id: effectiveRunId })}</div>
          </section>
        ) : runQuery.isSuccess && runInProgress ? (
          <section className="lx-review-queue" aria-label={t('review.queues.list.aria')}>
            <div className="lx-card__head"><strong>{t('review.queues.list.title')}</strong></div>
            <div className="lx-card__body lx-stack" role="status">
              <p>{t(runQuery.data.status === 'queued' ? 'review.queues.list.runQueued' : 'review.queues.list.runRunning', { id: effectiveRunId })}</p>
              <p>{t('review.queues.list.autoRefresh')} <Link href={`/analysis/history?run=${effectiveRunId}`}>{t('review.queues.list.viewProgress')}</Link></p>
            </div>
          </section>
        ) : runWithoutRanking ? (
          <section className="lx-review-queue" aria-label={t('review.queues.list.aria')}>
            <div className="lx-card__body lx-stack" role="status">
              <p>{t('review.queues.list.noRanking', { id: effectiveRunId })}</p>
              <Link href={`/analysis/history?run=${effectiveRunId}`}>{t('review.queues.list.viewEngines')}</Link>
            </div>
          </section>
        ) : runQuery.isSuccess && (
          <section className="lx-card" aria-label={t('review.queues.queue.aria')}>
          {/* Queue Selection Tabs: số đếm lấy từ GET /api/queues/{name}/ */}
          <div className="lx-tabs" role="tablist" aria-label={t('review.queues.tabs.aria')}>
            {([
              ['risk', 'review.queues.tab.risk', riskSummaryQuery],
              ['random', 'review.queues.tab.random', randomSummaryQuery],
            ] as const).map(([queue, label, summary]) => (
              <button
                key={queue}
                type="button"
                role="tab"
                className={`lx-tab ${activeQueue === queue ? 'is-active' : ''}`}
                onClick={() => handleQueueChange(queue)}
                aria-selected={activeQueue === queue}
              >
                <span>{t(label)}</span>
                {summary.isSuccess && <span className="lx-count lx-num">{summary.data.total}</span>}
              </button>
            ))}
          </div>

          <div className="lx-card__body lx-stack">
            <p>{t('review.queues.info.1')}</p>
            <p>{t('review.queues.info.2')}</p>
            <p className="lx-hint">{t('review.queues.info.3')}</p>
            {runQuery.data.engines.filter(engine => ['schema', 'geometry', 'duplicate', 'detector'].includes(engine.engine) && engine.status !== 'checked').map(engine => (
              <p key={engine.engine} className="lx-muted">{t('review.queues.engine.notChecked', { engine: engine.engine, status: engine.status.toUpperCase().replaceAll('_', ' '), reason: engine.reason ? ` — ${engine.reason}` : '' })}</p>
            ))}
          </div>
          {/* Filters Bar */}
          <div className="lx-review-filters lx-review-filters--4">
            <label className="lx-field">{t('review.queues.filter.search')}
              <span className="lx-search">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t('review.queues.filter.searchPlaceholder')}
                  aria-label={t('review.queues.filter.searchAria')}
                />
              </span>
            </label>
            <label className="lx-field">{t('review.queues.filter.priority')}
              <select
                className="lx-select"
                value={filters.priority ?? ''}
                onChange={(e) => handleFilterChange({ priority: (e.target.value as RankingPriority) || undefined })}
              >
                <option value="">{priorityTotal !== undefined ? t('review.queues.filter.allWithCount', { count: priorityTotal }) : t('review.queues.filter.all')}</option>
                {(Object.keys(PRIORITY_LABELS) as RankingPriority[]).map((p) => (
                  <option key={p} value={p}>{priorityCounts ? t('review.queues.filter.priorityOption', { label: t(PRIORITY_LABELS[p]), count: priorityCounts[p] }) : t(PRIORITY_LABELS[p])}</option>
                ))}
              </select>
            </label>
            <label className="lx-field">{t('review.queues.filter.family')}
              <select
                className="lx-select"
                value={filters.family ?? ''}
                onChange={(e) => handleFilterChange({ family: (e.target.value as IssueFamily) || undefined })}
              >
                <option value="">{t('review.queues.filter.all')}</option>
                {(Object.keys(FAMILY_LABELS) as IssueFamily[]).map((f) => (
                  <option key={f} value={f}>{t(FAMILY_LABELS[f])} ({f})</option>
                ))}
              </select>
            </label>
            <label className="lx-field">{t('review.queues.filter.origin')}
              <select
                className="lx-select"
                value={filters.origin ?? ''}
                onChange={(e) => handleFilterChange({ origin: (e.target.value as IssueOrigin) || undefined })}
              >
                <option value="">{t('review.queues.filter.all')}</option>
                <option value="engine">{t('review.queues.origin.engine')}</option>
                <option value="reviewer">{t('review.queues.origin.reviewer')}</option>
              </select>
            </label>
            <label className="lx-field">{t('review.queues.filter.state')}
              <select
                className="lx-select"
                value={filters.review_state ?? ''}
                onChange={(e) => handleFilterChange({ review_state: (e.target.value as FrameReviewState) || undefined })}
              >
                <option value="">{t('review.queues.filter.all')}</option>
                {(Object.keys(REVIEW_STATE_LABELS) as FrameReviewState[]).map((st) => (
                  <option key={st} value={st}>
                    {t(REVIEW_STATE_LABELS[st])}
                    {activeSummary.isSuccess ? ` (${activeSummary.data.counts[st] ?? 0})` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="lx-card__head">
            <div className="lx-row">
              <strong>{t('review.queues.list.title')}</strong>
              {activeSummary.isSuccess && (
                <span className="lx-hint" role="status">{t('review.queues.head.count', { count: activeSummary.data.total })}</span>
              )}
              {activeSummary.isPending && <span className="lx-hint">{t('review.queues.head.countLoading')}</span>}
              {activeSummary.isError && (
                <span className="lx-hint">
                  {t('review.queues.head.countError')}{' '}
                  <button
                    type="button"
                    className="lx-btn lx-btn--ghost lx-btn--sm"
                    onClick={() => activeSummary.refetch()}
                    aria-label={t('review.queues.head.countReloadAria')}
                  >
                    {t('review.queues.retry')}
                  </button>
                </span>
              )}
            </div>
            <div className="lx-actions">
              {hasFilters && (
                <button type="button" className="lx-btn lx-btn--ghost lx-btn--sm" onClick={handleResetFilters}>
                  {t('review.queues.filter.clear')}
                </button>
              )}
              <button
                type="button"
                className="lx-btn"
                onClick={() => claimMutation.mutate(undefined)}
                disabled={claimMutation.isPending || !runQuery.isSuccess}
                aria-label={t('review.queues.claim.nextAria')}
              >
                {claimMutation.isPending && claimMutation.variables === undefined
                  ? t('review.queues.claim.nextPending')
                  : t('review.queues.claim.next', { queue: activeQueue === 'risk' ? 'Risk' : 'Random' })}
              </button>
            </div>
          </div>

          {rankingQuery.isSuccess && rankingQuery.data.results.length > 0 && <div className="lx-card__body lx-row lx-gap-2">
            <label><input type="checkbox" aria-label={t('review.queues.select.allAria')}
              checked={allVisibleSelected} disabled={!visibleSelectable.length || claimMutation.isPending}
              onChange={() => setFrameSelection(allVisibleSelected
                ? selectedFrames.filter(frame => !visibleSelectable.some(visible => visible.frame_id === frame.frame_id))
                : [...selectedFrames, ...visibleSelectable.filter(frame => !selectedFrames.some(selected => selected.frame_id === frame.frame_id))])} /> {t('review.queues.select.all')}</label>
            <span aria-live="polite">{t('review.queues.select.count', { count: selectedFrames.length })}</span>
            <button type="button" className="lx-btn lx-btn--primary" disabled={!selectedFrames.length || claimMutation.isPending}
              onClick={() => startInspection(selectedFrames, [...selectedFrames].sort((a, b) => a.rank - b.rank)[0].frame_id)}>{t('review.queues.select.inspect')}</button>
            <button type="button" className="lx-btn lx-btn--sm" disabled={!selectedFrames.length || claimMutation.isPending}
              onClick={() => setFrameSelection([])}>{t('review.queues.select.clear')}</button>
          </div>}

          {/* Ranking Frames List */}
          {rankingQuery.isPending && (
            <div className="lx-card__body lx-muted" role="status">
              {t('review.queues.rank.loading', { queue: activeQueue })}
            </div>
          )}

          {rankingQuery.isError && (
            <div className="lx-card__body">
              <div role="alert" className="lx-callout">
                <div className="lx-callout__text">
                  {t('review.queues.rank.error', { error: errorMessage(rankingQuery.error) })}
                </div>
              </div>
              <button
                type="button"
                className="lx-btn lx-btn--sm lx-mt-1"
                onClick={() => rankingQuery.refetch()}
              >
                {t('review.queues.retry')}
              </button>
            </div>
          )}

          {rankingQuery.isSuccess && (
            <>
              {rankingQuery.data.results.length === 0 ? (
                <div className="lx-review-empty">
                  <p>
                    {hasFilters
                      ? t('review.queues.rank.emptyFiltered', { queue: activeQueue })
                      : t('review.queues.rank.empty', { queue: activeQueue })}
                  </p>
                  {hasFilters && (
                    <div>
                      <button
                        type="button"
                        className="lx-btn lx-btn--sm"
                        onClick={handleResetFilters}
                      >
                        {t('review.queues.rank.resetFilters')}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="lx-review-queue" role="list" aria-label={t('review.queues.rank.listAria')}>
                  {rankingQuery.data.results.map((frame: RankedFrame) => {
                    const title = frameTitle(frame, t);
                    const heldByOther =
                      frame.lease_holder_user_id !== null && frame.lease_holder_user_id !== currentUserId;
                    const isClaimingThis = claimMutation.isPending && claimMutation.variables === frame.frame_id;
                    return (
                    <article
                      key={`${frame.frame_key.cvat_task_id}-${frame.frame_key.frame_number}`}
                      className="lx-review-row"
                      role="listitem"
                    >
                      <span className="lx-review-rank">{frame.rank}</span>
                      <RankedFrameThumb frame={frame} />
                      <div className="lx-review-info">
                        <div className="lx-review-title">
                      <label className="lx-row lx-gap-1"><input type="checkbox" aria-label={t('review.queues.row.selectAria', { title })}
                        checked={selectedFrames.some(selected => selected.frame_id === frame.frame_id)}
                        disabled={!canSelectFrame(frame) || claimMutation.isPending}
                        onChange={event => setFrameSelection(event.target.checked ? [...selectedFrames, frame] : selectedFrames.filter(selected => selected.frame_id !== frame.frame_id))} /> {t('review.queues.row.select')}</label>
                          <h2 className="lx-h2">{title}</h2>
                          {frame.issue_counts && Object.keys(frame.issue_counts).length > 0 ? (
                            Object.entries(frame.issue_counts).map(([fam, count]) => (
                              <span key={fam} className="lx-review-badge">
                                <Icon name="alert" className="lx-review-icon" />
                                {t('review.queues.row.suspicion', { family: FAMILY_LABELS[fam as IssueFamily] ? t(FAMILY_LABELS[fam as IssueFamily]) : fam, code: fam, count })}
                              </span>
                            ))
                          ) : (
                            <span className="lx-subtle">{t('review.queues.row.noSuspicion')}</span>
                          )}
                          {frame.priority && (
                            <span className="lx-review-badge lx-review-badge--neutral">
                              {t(PRIORITY_LABELS[frame.priority])}
                            </span>
                          )}
                          <span className="lx-review-badge lx-review-badge--neutral">{frame.source === 'risk' ? t('review.queues.row.sourceRisk') : t('review.queues.row.sourceRandom')}</span>
                          {frame.missing_evidence && (
                            <span className="lx-badge lx-badge--warning" title={t('review.queues.row.missingTitle')} aria-label={t('review.queues.row.missingAria')}>{t('review.queues.row.missing')}</span>
                          )}
                        </div>
                        <div className="lx-mono lx-subtle">{t('review.queues.row.frameId', { id: frame.frame_id })}</div>
                        <div className="lx-review-meta">
                          <span><Icon name="frame" className="lx-review-icon" />{t('review.queues.row.frame', { n: frame.frame_key.frame_number })}</span>
                          <span>{t('review.queues.row.score', { score: frame.score.toFixed(3) })}</span>
                          <span className="lx-subtle">{t('review.queues.row.baseline', { score: frame.baseline_score.toFixed(3) })}</span>
                          <span className="lx-badge lx-badge--neutral">{REVIEW_STATE_LABELS[frame.review_state] ? t(REVIEW_STATE_LABELS[frame.review_state]) : frame.review_state}</span>
                          {frame.lease_holder_user_id ? (
                            <span className="lx-mono">{t('review.queues.row.holder', { id: frame.lease_holder_user_id })}</span>
                          ) : (
                            <span className="lx-subtle">{t('review.queues.row.noHolder')}</span>
                          )}
                        </div>
                        {frame.explanation && (
                          <details>
                            <summary className="lx-review-explain-toggle">{t('review.queues.row.explainSummary', { version: frame.score_version })}</summary>
                            <p className="lx-subtle">{t('review.queues.row.explainNote')}</p>
                            <pre className="lx-mono lx-review-explain">{JSON.stringify(frame.explanation, null, 2)}</pre>
                          </details>
                        )}
                      </div>
                      <button
                        type="button"
                        className="lx-btn lx-btn--primary lx-review-start"
                        aria-label={t('review.queues.row.startAria', { title })}
                        title={heldByOther ? t('review.queues.row.heldTitle', { id: frame.lease_holder_user_id }) : undefined}
                        disabled={claimMutation.isPending || heldByOther}
                        onClick={() => startInspection((rankingQuery.data?.results ?? []).filter(canSelectFrame), frame.frame_id)}
                      >
                        {isClaimingThis ? t('review.queues.row.claiming') : t('review.queues.row.start')}
                      </button>
                      {claimError && claimMutation.variables === frame.frame_id && (
                        <div role="alert" className="lx-callout" style={{ gridColumn: '1 / -1' }} aria-label={t('review.queues.row.startErrorAria', { title })}>
                          {claimError.message}
                        </div>
                      )}
                    </article>
                    );
                  })}
                </div>
              )}

              {/* Server Cursor Pager */}
              <div className="lx-card__foot">
                <span className="lx-hint">
                  {activeQueue === 'risk'
                    ? t('review.queues.foot.risk')
                    : t('review.queues.foot.random')}
                </span>
                <div className="lx-pager">
                  {rankingQuery.data.results.length > 0 && (
                    <span className="lx-hint lx-num">
                      {hasFilters || !activeSummary.isSuccess
                        ? t('review.queues.foot.pageCount', { count: rankingQuery.data.results.length })
                        : `${rankingQuery.data.results[0].rank}–${rankingQuery.data.results[rankingQuery.data.results.length - 1].rank} / ${activeSummary.data.total}`}
                    </span>
                  )}
                  <button
                    type="button"
                    className="lx-btn lx-btn--sm"
                    disabled={!prevCursor || rankingQuery.isFetching}
                    onClick={() => setCursor(prevCursor)}
                    aria-label={t('review.queues.foot.prev')}
                  >
                    {t('review.queues.foot.prev')}
                  </button>
                  <button
                    type="button"
                    className="lx-btn lx-btn--sm"
                    disabled={!nextCursor || rankingQuery.isFetching}
                    onClick={() => setCursor(nextCursor)}
                    aria-label={t('review.queues.foot.next')}
                  >
                    {t('review.queues.foot.next')}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      ))}
    </div>
  );
}

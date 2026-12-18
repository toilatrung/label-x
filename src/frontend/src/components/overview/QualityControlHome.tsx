'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getDatasets, cursorFrom, type Dataset } from '@/lib/snapshots/api';
import { useAuth } from '@/lib/auth/auth-context';
import { errorMessage } from '@/lib/api/errors';
import { useQueryClient } from '@tanstack/react-query';
import { DatasetHomeRow } from './DatasetHomeRow';
import { formatRelativeTime } from '@/lib/format';
import { translate, useI18n } from '@/lib/i18n';

/** Thời điểm hiện tại, cập nhật định kỳ để nhãn "x phút trước" không đứng yên. */
function useNow(intervalMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

interface QualityControlHomeProps {
  onDatasetSelect?: (dataset: Dataset) => void;
}

export function QualityControlHome({ onDatasetSelect }: QualityControlHomeProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, datasetId, setDatasetId, isLoading: isAuthLoading } = useAuth();
  const currentUserId = user?.id ?? null;

  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const [isScanningSearch, setIsScanningSearch] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [paginationError, setPaginationError] = useState<string | null>(null);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  // Dataset đọc trực tiếp từ CVAT ở mỗi request (backend không lưu bản sao): mốc đồng bộ là lần đọc thành công gần nhất.
  const [syncedAt, setSyncedAt] = useState<number | null>(null);
  const now = useNow(30_000);

  const [searchQuery, setSearchQuery] = useState('');

  const currentGen = useRef(0);
  const inFlightCursorRef = useRef<string | null>(null);
  const seenCursorsRef = useRef<Set<string>>(new Set());
  const lastAttemptedCursorRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Initial load with generation guard and auth scope reset
  useEffect(() => {
    if (isAuthLoading) return;

    const gen = ++currentGen.current;
    inFlightCursorRef.current = 'page1';
    seenCursorsRef.current = new Set();

    Promise.resolve().then(() => {
      if (!isMountedRef.current || gen !== currentGen.current) return;
      setIsLoading(true);
      setPaginationError(null);
      setInitialError(null);
      setDatasets([]);
      setNextCursor(undefined);
      setIsScanningSearch(false);
      setIsLoadingMore(false);
    });

    getDatasets()
      .then((page) => {
        if (inFlightCursorRef.current === 'page1') {
          inFlightCursorRef.current = null;
        }
        if (!isMountedRef.current || gen !== currentGen.current) return;
        setDatasets(page.results ?? []);
        setNextCursor(cursorFrom(page.next));
        setSyncedAt(Date.now());
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (inFlightCursorRef.current === 'page1') {
          inFlightCursorRef.current = null;
        }
        if (!isMountedRef.current || gen !== currentGen.current) return;
        setDatasets([]);
        setNextCursor(undefined);
        setInitialError(errorMessage(err));
        setIsLoading(false);
      });
  }, [refreshTrigger, currentUserId, isAuthLoading]);

  // Drive search coverage from current query / current cursor / loading state with bounded single-flight requests
  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      Promise.resolve().then(() => {
        if (isMountedRef.current) {
          setIsScanningSearch((prev) => (prev ? false : prev));
        }
      });
      return;
    }

    if (isLoading || !nextCursor || inFlightCursorRef.current) {
      return;
    }

    const gen = currentGen.current;
    const targetCursor = nextCursor;

    if (seenCursorsRef.current.has(targetCursor)) {
      lastAttemptedCursorRef.current = targetCursor;
      setPaginationError(translate('overview.home.searchLoop'));
      setIsScanningSearch(false);
      return;
    }

    inFlightCursorRef.current = targetCursor;
    setIsScanningSearch(true);
    setPaginationError(null);

    getDatasets(targetCursor)
      .then((page) => {
        if (inFlightCursorRef.current === targetCursor) {
          inFlightCursorRef.current = null;
        }
        if (!isMountedRef.current || gen !== currentGen.current) return;
        seenCursorsRef.current.add(targetCursor);
        const newResults = page.results ?? [];
        setDatasets((prev) => {
          const existingIds = new Set(prev.map((d) => d.id));
          const newItems = newResults.filter((d) => !existingIds.has(d.id));
          return [...prev, ...newItems];
        });
        const next = cursorFrom(page.next);
        if (next && (seenCursorsRef.current.has(next) || next === targetCursor)) {
          lastAttemptedCursorRef.current = next;
          setPaginationError(translate('overview.home.searchLoop'));
          setNextCursor(undefined);
          setIsScanningSearch(false);
          return;
        }
        setNextCursor(next);
        setIsScanningSearch(false);
      })
      .catch((err: unknown) => {
        if (inFlightCursorRef.current === targetCursor) {
          inFlightCursorRef.current = null;
        }
        if (!isMountedRef.current || gen !== currentGen.current) return;
        lastAttemptedCursorRef.current = targetCursor;
        setPaginationError(translate('overview.home.scanError', { error: errorMessage(err) }));
        setIsScanningSearch(false);
      });
  }, [searchQuery, nextCursor, isLoading]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  };

  const loadMore = useCallback(async (overrideCursor?: string) => {
    const targetCursor = overrideCursor || nextCursor;
    if (!targetCursor || isLoadingMore || isLoading || isScanningSearch || inFlightCursorRef.current) return;
    const gen = currentGen.current;

    if (seenCursorsRef.current.has(targetCursor)) {
      setPaginationError(translate('overview.page.paginationLoopShort'));
      return;
    }

    inFlightCursorRef.current = targetCursor;
    setIsLoadingMore(true);
    setPaginationError(null);

    try {
      const page = await getDatasets(targetCursor);
      if (!isMountedRef.current || gen !== currentGen.current) return;

      seenCursorsRef.current.add(targetCursor);
      setDatasets((prev) => {
        const existingIds = new Set(prev.map((d) => d.id));
        const newItems = (page.results ?? []).filter((d) => !existingIds.has(d.id));
        return [...prev, ...newItems];
      });
      const next = cursorFrom(page.next);
      if (next && (seenCursorsRef.current.has(next) || next === targetCursor)) {
        lastAttemptedCursorRef.current = targetCursor;
        setPaginationError(translate('overview.page.paginationLoopShort'));
        setNextCursor(undefined);
        return;
      }
      setNextCursor(next);
    } catch (err: unknown) {
      if (!isMountedRef.current || gen !== currentGen.current) return;
      lastAttemptedCursorRef.current = targetCursor;
      setPaginationError(translate('overview.home.loadMoreError', { error: errorMessage(err) }));
    } finally {
      if (gen === currentGen.current) {
        inFlightCursorRef.current = null;
        if (isMountedRef.current) {
          setIsLoadingMore(false);
        }
      }
    }
  }, [nextCursor, isLoadingMore, isLoading, isScanningSearch]);

  const handleRetryPagination = useCallback(() => {
    setPaginationError(null);
    const retryCursor = nextCursor || lastAttemptedCursorRef.current;
    if (retryCursor) {
      seenCursorsRef.current.delete(retryCursor);
      void loadMore(retryCursor);
    }
  }, [nextCursor, loadMore]);

  const filteredDatasets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return datasets;
    return datasets.filter((d) => {
      const matchName = d.name.toLowerCase().includes(q);
      const matchProject = `cvat project #${d.cvat_project_id}`.toLowerCase().includes(q) ||
        String(d.cvat_project_id).includes(q);
      const matchTaxonomy = d.taxonomy_version ? d.taxonomy_version.toLowerCase().includes(q) : false;
      const matchGuideline = d.guideline_version ? d.guideline_version.toLowerCase().includes(q) : false;
      return matchName || matchProject || matchTaxonomy || matchGuideline;
    });
  }, [datasets, searchQuery]);

  const handleSelectDataset = (ds: Dataset) => {
    setDatasetId(ds.id);
    onDatasetSelect?.(ds);
  };

  /** Nút hành động cuối dòng: chưa có run → tạo snapshot đầu tiên; có run → Quality Summary. */
  const handleOpenDataset = (ds: Dataset, href: string) => {
    setDatasetId(ds.id);
    onDatasetSelect?.(ds);
    router.push(href);
  };

  const handleRetryInitial = () => {
    currentGen.current++;
    inFlightCursorRef.current = null;
    seenCursorsRef.current = new Set();
    setIsLoading(true);
    setPaginationError(null);
    setDatasets([]);
    setNextCursor(undefined);
    setIsScanningSearch(false);
    setIsLoadingMore(false);
    setRefreshTrigger((prev) => prev + 1);
  };

  const handleSync = () => {
    // Làm mới cả danh sách lẫn số liệu từng dòng (task, run, gate).
    void queryClient.invalidateQueries({ queryKey: ['overview'] });
    handleRetryInitial();
  };

  const isRealDataActive = datasets.length > 0;
  const isEmpty = !isLoading && !initialError && datasets.length === 0;

  return (
    <>
      {/* Header */}
      <div className="lx-head">
        <div className="lx-head__text">
          <h1 className="lx-h1">{t('layout.nav.home')}</h1>
          <p className="lx-lead">
            {t('overview.home.lead')}
          </p>
        </div>
        <div className="lx-actions">
          <span className="lx-hint">
            {t('overview.home.synced', { when: syncedAt === null ? '—' : formatRelativeTime(syncedAt, now, locale) })}
          </span>
          <button type="button" className="lx-btn" onClick={handleSync}>
            {t('overview.home.resync')}
          </button>
        </div>
      </div>

      {/* Main card */}
      <section className="lx-card">
        {/* Toolbar */}
        <div className="lx-toolbar">
          <label className="lx-search">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" />
              <path d="m10.5 10.5 3 3" />
            </svg>
            <input
              type="search"
              aria-label={t('overview.home.searchLabel')}
              placeholder={t('overview.home.searchPlaceholder')}
              value={searchQuery}
              onChange={handleSearchChange}
            />
          </label>
          <span className="lx-hint">
            {isScanningSearch
              ? t('overview.home.searching', { shown: filteredDatasets.length, total: datasets.length })
              : t('overview.home.count', { shown: filteredDatasets.length, total: datasets.length })}
          </span>
        </div>

        {isLoading ? (
          <div className="lx-state--card-muted">
            {t('overview.home.loading')}
          </div>
        ) : null}

        {initialError && !isLoading && (
          <div className="lx-state--card" role="alert">
            <div className="lx-text-danger lx-mb-3">{t('overview.home.loadError', { error: initialError })}</div>
            <button type="button" className="lx-btn lx-btn--sm" onClick={handleRetryInitial}>{t('overview.home.retry')}</button>
          </div>
        )}

        {/* Real datasets table when connected */}
        {isRealDataActive && !isLoading && (
          filteredDatasets.length === 0 ? (
            paginationError ? (
              <div className="lx-state--card">
                <div className="lx-text-danger lx-mb-3">{paginationError}</div>
                <button
                  type="button"
                  className="lx-btn lx-btn--sm"
                  onClick={handleRetryPagination}
                >
                  {t('overview.home.retryPage')}
                </button>
              </div>
            ) : isScanningSearch ? (
              <div className="lx-state--card-muted">
                {t('overview.home.scanning')}
              </div>
            ) : (
              <div className="lx-state--card-muted">
                <div>{t('overview.home.noMatch', { query: searchQuery })}</div>
                <button
                  type="button"
                  className="lx-btn lx-btn--sm lx-mt-3"
                  onClick={() => setSearchQuery('')}
                >
                  {t('overview.home.clearSearch')}
                </button>
              </div>
            )
          ) : (
            <div className="lx-scroll">
              <table className="lx-table lx-table--min-1040">
                <thead>
                  <tr>
                    <th>Dataset</th>
                    <th className="r">{t('overview.home.col.taskJob')}</th>
                    <th className="r">Frame</th>
                    <th>{t('overview.home.col.latestRun')}</th>
                    <th className="r">{t('common.term.coverage')}</th>
                    <th className="r">{t('overview.home.col.openIssues')}</th>
                    <th>Gate</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDatasets.map((ds) => (
                    <DatasetHomeRow
                      key={ds.id}
                      dataset={ds}
                      isSelected={ds.id === datasetId}
                      onSelect={handleSelectDataset}
                      onOpen={handleOpenDataset}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {isEmpty && (
          <div className="lx-state--card-muted">
            {t('overview.home.empty')}
          </div>
        )}

        {/* Pagination error and working retry */}
        {paginationError && filteredDatasets.length > 0 && (
          <div className="lx-pagination-retry">
            <span className="lx-text-danger lx-mr-3">{paginationError}</span>
            <button
              type="button"
              className="lx-btn lx-btn--sm"
              onClick={handleRetryPagination}
              disabled={isLoadingMore}
            >
              {t('overview.home.retryPage')}
            </button>
          </div>
        )}

        {/* Pagination if more available */}
        {nextCursor && !isLoading && !paginationError && (
          <div className="lx-pagination-more">
            <button
              type="button"
              className="lx-btn lx-btn--sm"
              onClick={() => void loadMore()}
              disabled={isLoadingMore || isScanningSearch}
            >
              {isLoadingMore || isScanningSearch ? t('overview.home.loadingMore') : t('overview.home.loadMore')}
            </button>
          </div>
        )}

        {/* Table footer */}
        <div className="lx-table__foot">
          <b>{t('overview.home.footBold')}</b> {t('overview.home.foot')}
        </div>
      </section>
    </>
  );
}

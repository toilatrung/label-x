'use client';

import React, { useEffect, useState, useRef } from 'react';
import { apiClient } from '@/lib/api/client';
import type { components } from '@/lib/api/contract';
import { useT } from '@/lib/i18n';

type GuidelineRule = components['schemas']['GuidelineRule'];

export interface ReviewGuidelineLookupProps {
  ruleId?: string | null;
  guidelineVersion?: string | null;
}

export function ReviewGuidelineLookup({
  ruleId,
  guidelineVersion,
}: ReviewGuidelineLookupProps) {
  const t = useT();
  const trimmedRuleId = ruleId?.trim();
  const trimmedVersion = guidelineVersion?.trim();
  const lookupKey = `${trimmedRuleId || ''}:${trimmedVersion || ''}`;

  const [rule, setRule] = useState<GuidelineRule | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(trimmedRuleId && trimmedVersion));
  const [error, setError] = useState<string | null>(null);
  const [prevLookupKey, setPrevLookupKey] = useState<string>(lookupKey);
  const reqSeq = useRef<number>(0);

  // Reset state during render when rule or version props change
  if (lookupKey !== prevLookupKey) {
    setPrevLookupKey(lookupKey);
    setRule(null);
    setError(null);
    setLoading(Boolean(trimmedRuleId && trimmedVersion));
  }

  useEffect(() => {
    // Invalidate any in-flight lookup whenever rule or version changes
    reqSeq.current += 1;
    const currentReqId = reqSeq.current;
    const abortCtrl = new AbortController();

    if (!trimmedRuleId || !trimmedVersion) {
      return () => {
        abortCtrl.abort();
      };
    }

    apiClient
      .GET('/api/guidelines/rules/{rule_id}/', {
        params: {
          path: { rule_id: trimmedRuleId },
          query: { version: trimmedVersion },
        },
        signal: abortCtrl.signal,
      })
      .then(({ data, error: apiErr }) => {
        // Discard stale out-of-order response
        if (currentReqId !== reqSeq.current) return;

        if (apiErr || !data) {
          // Clear rule so no stale rule remains visible after failure
          setRule(null);
          setError(t('review.guideline.notFound', { rule: trimmedRuleId, version: trimmedVersion }));
          return;
        }

        // Verify returned rule_id matches requested rule_id
        if (data.rule_id !== trimmedRuleId) {
          setRule(null);
          setError(t('review.guideline.ruleMismatch', { returned: data.rule_id, requested: trimmedRuleId }));
          return;
        }

        // Verify returned version matches the requested pinned snapshot version
        const returnedVersion = data.guideline_version ?? (data as unknown as { version?: string }).version;
        if (returnedVersion !== trimmedVersion) {
          setRule(null);
          setError(t('review.guideline.versionMismatch', { returned: returnedVersion, requested: trimmedVersion }));
          return;
        }

        // Exact GuidelineRule schema fields: rule_id, section, content, guideline_version
        const normalizedRule: GuidelineRule = {
          rule_id: data.rule_id,
          guideline_version: returnedVersion,
          section: data.section ?? (data as unknown as { title?: string }).title ?? '',
          content: data.content ?? (data as unknown as { title?: string }).title ?? '',
        };
        setRule(normalizedRule);
      })
      .catch((err: unknown) => {
        if (abortCtrl.signal.aborted || currentReqId !== reqSeq.current) return;
        setRule(null);
        setError(t('review.guideline.loadError', { message: err instanceof Error ? err.message : t('review.guideline.connectionError') }));
      })
      .finally(() => {
        if (currentReqId === reqSeq.current) {
          setLoading(false);
        }
      });

    return () => {
      reqSeq.current += 1;
      abortCtrl.abort();
    };
    // `t` only changes with the locale; a locale switch must not refetch or reset the lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmedRuleId, trimmedVersion]);

  const missingSnapshotVersion = Boolean(trimmedRuleId && !trimmedVersion);
  const activeError = missingSnapshotVersion
    ? t('review.guideline.missingVersion')
    : error;

  return (
    <div className="lx-stack" style={{ gap: '10px' }}>
      {/* Guidelines Accordion */}
      <details open={Boolean(ruleId)}>
        <summary style={{ cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
          {t('review.guideline.summary')} {ruleId ? `· ${t('review.guideline.summaryRule', { rule: ruleId })}` : ''}
        </summary>
        <div style={{ marginTop: '8px' }}>
          {loading && <p className="lx-muted" style={{ fontSize: '12px' }}>{t('review.guideline.loading')}</p>}
          {activeError && (
            <div className="lx-callout lx-callout--warning" role="alert" style={{ padding: '6px 10px', fontSize: '12px' }}>
              <span className="lx-callout__text">{activeError}</span>
            </div>
          )}
          {rule && (
            <div>
              <p className="lx-muted" style={{ margin: '4px 0 6px', fontSize: '13px' }}>
                {rule.content}
              </p>
              <span className="lx-subtle" style={{ fontSize: '11px' }}>
                {t('review.guideline.meta', { version: rule.guideline_version.startsWith('v') ? rule.guideline_version : `v${rule.guideline_version}`, section: rule.section, rule: rule.rule_id })}
              </span>
            </div>
          )}
          {!ruleId && !loading && (
            <p className="lx-subtle" style={{ fontSize: '12px', margin: '4px 0' }}>
              {t('review.guideline.noRule')}
            </p>
          )}
        </div>
      </details>

    </div>
  );
}

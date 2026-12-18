'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/lib/auth/auth-context';
import { useRoleLabel } from '@/lib/auth/useRoleLabel';
import { useT, type MessageKey } from '@/lib/i18n';

export type RunState = 'checked' | 'partial' | 'running' | 'failed';

// Chấm trạng thái Quality Control Run theo ContextBarStates.dc.html; tên trạng thái nằm ở tooltip và aria-label.
const RUN_STATES: Record<RunState, { label: MessageKey; tone: string }> = {
  checked: { label: 'layout.ctx.run.checked', tone: 'lx-dot--success' },
  partial: { label: 'layout.ctx.run.partial', tone: 'lx-dot--warning' },
  running: { label: 'layout.ctx.run.running', tone: 'lx-dot--info' },
  failed: { label: 'layout.ctx.run.failed', tone: 'lx-dot--danger' },
};

interface ContextBarProps {
  datasetName?: string;
  datasetIdOverride?: number | null;
  snapshotName?: string;
  /** Revision của Snapshot đã khoá, ví dụ "rev f02a6d". */
  snapshotRevision?: string;
  isReadOnly?: boolean;
  guidelineVersion?: string;
  taxonomyVersion?: string;
  activeRun?: string;
  runState?: RunState;
  scopeName?: string;
}

const Chevron = () => <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M3 4.5 6 7.5 9 4.5" /></svg>;

export function ContextBar({
  datasetName,
  datasetIdOverride,
  snapshotName,
  snapshotRevision,
  isReadOnly = false,
  guidelineVersion = '—',
  taxonomyVersion = '—',
  activeRun,
  runState,
  scopeName,
}: ContextBarProps) {
  const { user, session, datasetId, setDatasetId } = useAuth();
  const t = useT();
  const roleLabel = useRoleLabel()(user?.role);
  const snapshotLabel = snapshotName ?? t('common.notSelected');
  const runLabel = activeRun ?? t('common.notSelected');
  const effectiveDatasetId = datasetIdOverride === undefined ? datasetId : datasetIdOverride;
  const datasetLabel = datasetName ?? (effectiveDatasetId === null ? t('common.notSelected')
    : `Dataset #${effectiveDatasetId}`);
  // Dataset chọn được trong phạm vi quyền của phiên; vai trò toàn hệ thống chọn dataset ở màn hình làm việc.
  const options = [...new Set(session?.roles.flatMap((assignment) => (assignment.dataset_id === null ? [] : [assignment.dataset_id])) ?? [])];
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusItem = (index: number) => requestAnimationFrame(() => {
    root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]')[index]?.focus();
  });
  function menuKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  const datasetContent = <>
    <span className="lx-chip__k">{t('layout.ctx.dataset')}</span>
    <span className="lx-chip__v">{datasetLabel}</span>
    {isReadOnly && <span className="lx-tag lx-tag--ro">{t('layout.ctx.readOnly')}</span>}
  </>;
  const run = runState ? RUN_STATES[runState] : null;

  return (
    <div className="lx-ctxbar" aria-label={t('layout.ctx.aria')}>
      <div className="lx-row lx-context-items">
        {options.length > 1 && datasetIdOverride === undefined ? (
          <div className="lx-ctx" ref={root}>
            <button ref={trigger} type="button" className="lx-chip" aria-haspopup="menu" aria-expanded={open} onClick={() => { const next = !open; setOpen(next); if (next) focusItem(Math.max(0, options.indexOf(datasetId ?? -1))); }}
              onKeyDown={(event) => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true); focusItem(Math.max(0, options.indexOf(datasetId ?? -1))); } }}>
              {datasetContent}<Chevron />
            </button>
            {open && <div className="lx-menu" role="menu" onKeyDown={menuKey}>
              <div className="lx-menu__head">{t('layout.ctx.datasetMenu')}</div>
              {options.map((id) => <button key={id} type="button" role="menuitem" className={`lx-menu__item${id === datasetId ? ' is-active' : ''}`}
                onClick={() => { setDatasetId(id); setOpen(false); }}>
                <span className="lx-menu__t">Dataset #{id}</span>
              </button>)}
            </div>}
          </div>
        ) : <div className="lx-chip lx-chip--static">{datasetContent}</div>}

        <div className="lx-chip lx-chip--static">
          <span className="lx-chip__k">{t('layout.ctx.run')}</span>
          <span className="lx-chip__v lx-mono">{runLabel}</span>
          {run && <span className={`lx-dot ${run.tone}`} role="img" aria-label={t('layout.ctx.runStatusAria', { label: t(run.label) })} title={t('layout.ctx.runStatusTip', { label: t(run.label) })} />}
        </div>

        <div className="lx-chip lx-chip--static" title={t('layout.ctx.snapshotTip')}>
          <span className="lx-chip__k">{t('layout.ctx.snapshot')}</span>
          <span className="lx-chip__v lx-mono">{snapshotLabel}</span>
          {snapshotRevision && <span className="lx-chip__rev lx-mono">{snapshotRevision}</span>}
          {snapshotName !== undefined && <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" role="img" aria-label={t('layout.ctx.locked')}><rect x="3.5" y="7" width="9" height="6.5" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></svg>}
        </div>

        {effectiveDatasetId !== null && <div className="lx-chip lx-chip--static">
          <span className="lx-chip__k">{t('layout.ctx.scope')}</span>
          <span className="lx-chip__v">{scopeName ?? t('layout.ctx.wholeDataset')}</span>
        </div>}

        <div className="lx-chip lx-chip--static">
          <span className="lx-chip__k">{t('layout.ctx.guideline')}</span>
          <span className="lx-chip__v">{guidelineVersion}</span>
        </div>

        <div className="lx-chip lx-chip--static">
          <span className="lx-chip__k">{t('layout.ctx.taxonomy')}</span>
          <span className="lx-chip__v">{taxonomyVersion}</span>
        </div>

        <div className="lx-chip lx-chip--static lx-chip--role">
          <span className="lx-chip__k">{t('layout.ctx.role')}</span>
          <span className="lx-chip__v lx-chip__v--primary">{roleLabel}</span>
        </div>
      </div>
    </div>
  );
}

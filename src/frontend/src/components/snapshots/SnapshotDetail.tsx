'use client';

import React from 'react';
import Link from 'next/link';
import { snapshotCode } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { safeCvatUrl, snapshotStatus, type Snapshot } from '@/lib/snapshots/api';

function JobRow({ job, drift }: { job: Snapshot['jobs'][number]; drift: boolean }) {
  const { t } = useI18n();
  const [frameIndex, setFrameIndex] = React.useState(0);
  const safeIndex = job.frames.length > 0 ? Math.min(Math.max(0, frameIndex), job.frames.length - 1) : 0;
  const frame = job.frames[safeIndex];
  const jobUrl = safeCvatUrl(job.cvat_url);
  const frameUrl = frame ? safeCvatUrl(frame.cvat_url) : null;


  return <tr>
    <td>Job #{job.cvat_job_id}{drift && <span className="lx-badge lx-badge--danger">Drift</span>}</td>
    <td>Task #{job.cvat_task_id}</td>
    <td>{job.assignee_user_id === null ? t('analysis.detail.unassigned') : t('analysis.page.userNo', { id: job.assignee_user_id })}</td>
    <td className="lx-mono lx-wrap-any">{job.job_hash || t('analysis.detail.none')}</td>
    <td>{jobUrl ? <a href={jobUrl} target="_blank" rel="noopener noreferrer">{t('analysis.detail.openJob')}</a> : t('analysis.detail.invalidLink')}</td>
    <td className="lx-td--control">{job.frames.length > 0 ? <div className="lx-frame-pick">
      <select className="lx-select" aria-label={t('analysis.detail.frameOfJob', { id: job.cvat_job_id })} value={safeIndex}
        onChange={event => setFrameIndex(Number(event.target.value))}>
        {job.frames.map((item, index) => <option key={item.frame_index} value={index}>
          Frame {item.frame_index} · {item.file_name}</option>)}
      </select>
      {frameUrl && <a href={frameUrl} target="_blank" rel="noopener noreferrer">{t('analysis.detail.openFrame')}</a>}
    </div> : '—'}</td>
  </tr>;
}

export function SnapshotDetail({ item }: { item: Snapshot }) {
  const { t, locale, formatDateTime } = useI18n();
  const drift = item.drift_jobs.length > 0;
  return <section className="lx-card" aria-label={t('analysis.detail.aria')}>
    <div className="lx-card__head"><h2 className="lx-h2">{snapshotCode(item.id)}</h2>
      <span className={`lx-badge lx-badge--${item.status === 'locked' ? 'success' : item.status === 'failed' ? 'danger' : 'info'}`}>
        {snapshotStatus(item.status, locale)}</span></div>
    <div className="lx-card__body lx-stack">
      <dl className="lx-kv">
        <dt>Dataset</dt><dd>#{item.dataset_id}</dd>
        <dt>{t('analysis.detail.totalHash')}</dt><dd className="lx-mono lx-wrap-any">{item.revision_hash || t('analysis.detail.none')}</dd>
        <dt>{t('analysis.detail.parent')}</dt><dd>{item.parent_snapshot_id ? <Link href={`/analysis?snapshotId=${item.parent_snapshot_id}`}>
          {snapshotCode(item.parent_snapshot_id)}</Link> : t('analysis.detail.noParent')}</dd>
        <dt>{t('analysis.detail.skippedShapes')}</dt><dd>{item.out_of_scope_shapes ?? t('analysis.detail.noData')}</dd>
        <dt>Taxonomy</dt><dd>{item.taxonomy_version || '—'}</dd>
        <dt>Guideline</dt><dd>{item.guideline_version || '—'}</dd>
        <dt>{t('analysis.detail.createdAt')}</dt><dd>{formatDateTime(item.created_at)}</dd>
        <dt>{t('analysis.detail.lockedAt')}</dt><dd>{item.locked_at ? formatDateTime(item.locked_at) : t('analysis.detail.notLocked')}</dd>
      </dl>
      <div className={`lx-callout lx-callout--${drift ? 'warning' : 'info'}`} role="status">
        {drift ? t('analysis.detail.driftJobs', { jobs: item.drift_jobs.join(', ') }) : item.status === 'locked' ?
          t('analysis.detail.noDrift') : item.status === 'failed' && item.failure_reason === 'drift_detected' ?
          t('analysis.detail.driftNoList') : t('analysis.detail.driftUnknown')}
      </div>
      {item.status === 'failed' && <div className="lx-callout" role="alert">
        {item.failure_reason === 'drift_detected' ? t('analysis.detail.driftFailed') :
          t('analysis.detail.exportFailed')}</div>}
      <div className="lx-scroll"><table className="lx-table lx-table--controls"><caption>{t('analysis.detail.jobsCaption')}</caption>
        <thead><tr><th>Job</th><th>Task</th><th>{t('analysis.detail.col.assignee')}</th><th>Hash</th><th>CVAT</th><th>Frame</th></tr></thead>
        <tbody>{item.jobs.map(job => <JobRow key={`${item.id}:${job.cvat_job_id}`} job={job} drift={item.drift_jobs.includes(job.cvat_job_id)} />)}</tbody>
      </table></div>
      {!item.jobs.length && <p className="lx-muted">{t('analysis.detail.noJobs')}</p>}
    </div>
  </section>;
}

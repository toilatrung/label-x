'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth/auth-context';
import { hasDatasetPermission } from '@/lib/auth/roles';
import { useTasks } from '@/lib/snapshots/queries';
import { safeCvatUrl } from '@/lib/snapshots/api';
import { errorMessage } from '@/lib/api/errors';
import { useI18n, type MessageKey } from '@/lib/i18n';

const STAGES: Record<string, MessageKey> = { annotation: 'review.queues.cvat.stage.annotation', validation: 'review.queues.cvat.stage.validation', acceptance: 'review.queues.cvat.stage.acceptance' };
const STATES: Record<string, MessageKey> = { new: 'review.queues.cvat.state.new', in_progress: 'review.queues.cvat.state.in_progress', rejected: 'review.queues.cvat.state.rejected', completed: 'review.queues.cvat.state.completed' };

/** CVAT jobs are visible before a snapshot or QC run exists. */
export function CvatJobsPanel() {
  const { t } = useI18n();
  const { session, datasetId } = useAuth();
  const jobs = useTasks(session?.user.id, datasetId, datasetId !== null);
  const [search, setSearch] = React.useState('');
  if (datasetId === null) return null;
  const rows = (jobs.data ?? []).flatMap(task => task.jobs.map(job => ({ task, job })));
  const visible = rows.filter(({ task, job }) => `${task.name} ${task.cvat_task_id} ${job.cvat_job_id} ${job.assignee_name ?? ''}`
    .toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const canPrepare = hasDatasetPermission(session, datasetId, role => role === 'qa_lead' || role === 'super_admin');
  return <section className="lx-card" aria-label={t('review.queues.cvat.aria')}>
    <div className="lx-card__head lx-row lx-row--between">
      <h2 className="lx-h2">{t('review.queues.cvat.title')} <span className="lx-hint">({rows.length})</span></h2>
      <button type="button" className="lx-btn lx-btn--sm" disabled={jobs.isFetching} onClick={() => void jobs.refetch()}>
        {jobs.isFetching ? t('review.queues.cvat.loading') : t('review.queues.cvat.refresh')}
      </button>
    </div>
    <div className="lx-card__body lx-stack">
      <p className="lx-muted">{t('review.queues.cvat.intro')}</p>
      <input className="lx-input" aria-label={t('review.queues.cvat.searchAria')} placeholder={t('review.queues.cvat.searchPlaceholder')}
        value={search} onChange={event => setSearch(event.target.value)} />
      {jobs.isPending && <p role="status">{t('review.queues.cvat.loadingJobs')}</p>}
      {jobs.isError && <p role="alert">{errorMessage(jobs.error)}</p>}
      {jobs.isSuccess && !rows.length && <p className="lx-muted">{t('review.queues.cvat.empty')}</p>}
      {!!rows.length && <div className="lx-scroll"><table className="lx-table"><thead><tr>
        <th>{t('review.queues.cvat.th.job')}</th><th>{t('review.queues.cvat.th.task')}</th><th>{t('review.queues.cvat.th.assignee')}</th><th>{t('review.queues.cvat.th.stage')}</th><th>{t('review.queues.cvat.th.state')}</th><th>{t('review.queues.cvat.th.actions')}</th>
      </tr></thead><tbody>{visible.map(({ task, job }) => {
        const url = safeCvatUrl(job.cvat_url);
        return <tr key={job.cvat_job_id}>
          <td>{t('review.queues.cvat.row.job', { id: job.cvat_job_id })}</td><td>{task.name} · #{task.cvat_task_id}</td>
          <td>{job.assignee_name || (job.assignee_cvat_user_id ? `CVAT #${job.assignee_cvat_user_id}` : t('review.queues.cvat.row.unassigned'))}</td>
          <td>{job.stage ? STAGES[job.stage] ? t(STAGES[job.stage]) : job.stage : '—'}</td>
          <td>{job.state ? STATES[job.state] ? t(STATES[job.state]) : job.state : '—'}</td>
          <td><div className="lx-row lx-gap-2">
            {url && <a href={url} target="_blank" rel="noopener noreferrer">{t('review.queues.cvat.open')}</a>}
            {canPrepare && <Link href={`/analysis?jobId=${job.cvat_job_id}`}>{t('review.queues.cvat.snapshot')}</Link>}
          </div></td>
        </tr>;
      })}</tbody></table></div>}
      {!!rows.length && !visible.length && <p className="lx-muted">{t('review.queues.cvat.noMatch')}</p>}
    </div>
  </section>;
}

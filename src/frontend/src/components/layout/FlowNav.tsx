'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth/auth-context';
import { canAccessAnalysis, canAccessReview, canAccessReports } from '@/lib/auth/roles';
import type { UserRole } from '@/types/auth';
import { useT, type MessageKey, type TFunction } from '@/lib/i18n';

export type FlowModule = 'analysis' | 'review' | 'reports';

interface FlowStep { href: string; title: MessageKey; description?: MessageKey }

// Nhãn và liên kết lấy từ docs/design/screens/FlowNav.dc.html.
const FLOWS: Record<FlowModule, { title: MessageKey; steps: FlowStep[]; permission: (role: UserRole) => boolean }> = {
  analysis: { title: 'layout.flow.analysis', permission: canAccessAnalysis, steps: [
    { href: '/analysis', title: 'layout.flow.analysis.snapshot' },
    { href: '/analysis/config', title: 'layout.flow.analysis.config' },
    { href: '/analysis/history', title: 'layout.flow.analysis.history' }] },
  review: { title: 'layout.flow.review', permission: canAccessReview, steps: [
    { href: '/review', title: 'layout.flow.review.queue', description: 'layout.flow.review.queue.desc' },
    { href: '/review/workspace', title: 'layout.flow.review.workspace', description: 'layout.flow.review.workspace.desc' },
    { href: '/review/rework', title: 'layout.flow.review.rework', description: 'layout.flow.review.rework.desc' }] },
  reports: { title: 'layout.flow.reports', permission: canAccessReports, steps: [
    { href: '/reports', title: 'layout.flow.reports.report' },
    { href: '/reports/gate', title: 'layout.flow.reports.gate' },
    { href: '/reports/releases', title: 'layout.flow.reports.releases' }] },
};

const ARROW_PREV = 'M10 3 5 8l5 5';
const ARROW_NEXT = 'M6 3l5 5-5 5';

function Arrow({ step, direction, t }: { step?: FlowStep; direction: 'prev' | 'next'; t: TFunction }) {
  const tip = step ? t(direction === 'prev' ? 'layout.flow.prev' : 'layout.flow.next', { title: t(step.title) })
    : t(direction === 'prev' ? 'layout.flow.first' : 'layout.flow.last');
  const icon = <svg viewBox="0 0 16 16" aria-hidden="true"><path d={direction === 'prev' ? ARROW_PREV : ARROW_NEXT} /></svg>;
  if (!step) return <span className="lx-iconbtn lx-flow__arrow is-off" role="img" aria-label={tip} data-tip={tip}>{icon}</span>;
  return <Link className="lx-iconbtn lx-flow__arrow" href={step.href} aria-label={tip} data-tip={tip}>{icon}</Link>;
}

export function FlowNav({
  flow,
  currentStep = 1,
  variant = 'stepper',
  inCard = false,
}: {
  flow: FlowModule;
  currentStep?: number;
  variant?: 'stepper' | 'tabs';
  inCard?: boolean;
}) {
  const { hasPermission } = useAuth();
  const t = useT();
  const definition = FLOWS[flow];
  if (!hasPermission(definition.permission, flow === 'review')) return null;
  const index = Math.min(Math.max(currentStep, 1), definition.steps.length) - 1;

  if (variant === 'tabs') {
    const tabs = (
      <nav className="lx-tabs lx-tabs--inset" role="tablist" aria-label={t(definition.title)}>
        {definition.steps.map((step, i) => (
          <Link
            key={step.href}
            href={step.href}
            role="tab"
            aria-selected={i === index}
            aria-current={i === index ? 'step' : undefined}
            className={`lx-tab${i === index ? ' is-active' : ''}`}
            style={{ textDecoration: 'none' }}
          >
            {t(step.title)}
          </Link>
        ))}
      </nav>
    );

    if (inCard) {
      return tabs;
    }

    return (
      <section className="lx-card lx-flow-tabs" aria-label={t(definition.title)}>
        {tabs}
      </section>
    );
  }

  return <nav className="lx-flow" aria-label={t(definition.title)}>
    <Arrow direction="prev" step={definition.steps[index - 1]} t={t} />
    <ol className="lx-flow__steps">
      {definition.steps.map((step, i) => <li key={step.href} className={`lx-flow__step${i === index ? ' is-active' : ''}`}>
        <Link href={step.href} aria-current={i === index ? 'step' : undefined}>
          <span className="lx-flow__n">{i + 1}</span>
          <span>{t(step.title)}{step.description && <small className="lx-flow__description">{t(step.description)}</small>}</span>
        </Link>
      </li>)}
    </ol>
    <span className="lx-flow__pos">{t('layout.flow.position', { n: index + 1, total: definition.steps.length })}</span>
    <Arrow direction="next" step={definition.steps[index + 1]} t={t} />
  </nav>;
}

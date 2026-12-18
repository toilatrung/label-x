'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth/auth-context';
import { canAccessAnalysis, canAccessReview, canAccessEscalations, canAccessCalibration,
  canAccessReports, canAccessConfiguration, canAccessGuidelines } from '@/lib/auth/roles';
import { Icon } from '@/components/ui/Icon';
import { ProfileModal } from '@/components/layout/ProfileModal';
import { BrandMark } from '@/components/ui/BrandMark';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { useRoleLabel } from '@/lib/auth/useRoleLabel';
import { useT, type MessageKey } from '@/lib/i18n';

interface MenuItem { key: string; label: MessageKey; icon: string; href?: string; desc?: MessageKey; }
interface Module { key: string; label: MessageKey; href?: string; items?: MenuItem[]; }

export function TopBar({ activeKey }: { activeKey?: string }) {
  const { user, logout, hasPermission } = useAuth();
  const pathname = usePathname();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const userButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const t = useT();
  const roleName = useRoleLabel()(user?.role);
  const initials = user?.fullName.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'LX';
  const closeAll = () => setOpenMenu(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpenMenu(null); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpenMenu(null); trigger.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);

  const configItems: MenuItem[] = [];
  if (hasPermission(canAccessGuidelines)) configItems.push(
    { key: 'rules', label: 'layout.nav.rules', icon: 'rules', href: '/configuration/rules-thresholds', desc: 'layout.nav.rules.desc' },
    { key: 'models', label: 'layout.nav.models', icon: 'model', href: '/configuration/guidelines', desc: 'layout.nav.models.desc' });
  if (hasPermission(canAccessConfiguration)) configItems.push(
    { key: 'workflow', label: 'layout.nav.workflow', icon: 'users', href: '/configuration', desc: 'layout.nav.workflow.desc' });
  const modules: Module[] = [
    { key: 'overview', label: 'layout.nav.overview', items: [{ key: 'home', label: 'layout.nav.home', icon: 'home', href: '/', desc: 'layout.nav.home.desc' },
      { key: 'summary', label: 'layout.nav.summary', icon: 'chart', href: '/?view=summary', desc: 'layout.nav.summary.desc' }] },
    ...(hasPermission(canAccessAnalysis) ? [{ key: 'analysis', label: 'layout.nav.analysis', href: '/analysis' }] as Module[] : []),
    ...(hasPermission(canAccessReview, true) ? [{ key: 'review', label: 'layout.nav.review', href: '/review' }] as Module[] : []),
    ...(hasPermission(canAccessEscalations, true) ? [{ key: 'escalations', label: 'layout.nav.escalations', href: '/escalations' }] as Module[] : []),
    ...(hasPermission(canAccessCalibration) ? [{ key: 'calibration', label: 'layout.nav.calibration', items: [
      { key: 'performance', label: 'layout.nav.performance', icon: 'chart', href: '/calibration/performance', desc: 'layout.nav.performance.desc' },
      { key: 'benchmark', label: 'layout.nav.benchmark', icon: 'target', href: '/calibration/benchmark', desc: 'layout.nav.benchmark.desc' },
      { key: 'audit', label: 'layout.nav.audit', icon: 'check', href: '/calibration/audit-sampling', desc: 'layout.nav.audit.desc' },
      { key: 'calibrationItem', label: 'layout.nav.calibrationItem', icon: 'scale', href: '/calibration/calibration', desc: 'layout.nav.calibrationItem.desc' }] }] as Module[] : []),
    ...(hasPermission(canAccessReports) ? [{ key: 'reports', label: 'layout.nav.reports', href: '/reports' }] as Module[] : []),
    ...(configItems.length ? [{ key: 'configuration', label: 'layout.nav.configuration', items: configItems }] as Module[] : []),
  ];
  const active = pathname.startsWith('/configuration') ? 'configuration' : pathname.startsWith('/escalations') ? 'escalations' : pathname.startsWith('/review') ? 'review'
    : pathname.startsWith('/analysis') ? 'analysis' : pathname.startsWith('/calibration') ? 'calibration'
    : pathname.startsWith('/reports') ? 'reports' : activeKey || 'overview';
  function toggle(key: string, event: React.MouseEvent<HTMLButtonElement>) {
    trigger.current = event.currentTarget;
    setOpenMenu(openMenu === key ? null : key);
  }
  function menuKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next]?.focus();
  }
  function triggerKey(event: React.KeyboardEvent<HTMLButtonElement>, key: string) {
    if (event.key !== 'ArrowDown') return;
    event.preventDefault(); trigger.current = event.currentTarget; setOpenMenu(key);
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`#nav-menu-${key} [role="menuitem"]:not(:disabled)`)?.focus());
  }
  return <header className="lx-topnav" ref={root}>
    <Link className="lx-logo" href="/" aria-label={t('layout.nav.homeAria')} onClick={closeAll}><BrandMark inverse /></Link>
    <nav className="lx-nav" aria-label={t('layout.nav.aria')}>
      {modules.map(module => <div className="lx-nav__group" key={module.key}>
        {module.items ? <>
          <button className={`lx-navbtn${active === module.key ? ' is-active' : ''}`} type="button"
            aria-haspopup="menu" aria-expanded={openMenu === module.key} aria-controls={`nav-menu-${module.key}`}
            onClick={event => toggle(module.key, event)} onKeyDown={event => triggerKey(event, module.key)}>
            {t(module.label)}<Icon name="chevron" />
          </button>
          {openMenu === module.key && <div className="lx-menu" role="menu" id={`nav-menu-${module.key}`} onKeyDown={menuKey}>
            {module.items.map(item => item.href ? <Link key={item.key} href={item.href} role="menuitem" aria-label={t(item.label)}
              className={`lx-menu__item${pathname === item.href ? ' is-active' : ''}`} aria-current={pathname === item.href ? 'page' : undefined}
              onClick={closeAll}><span className="lx-menu__t">{t(item.label)}</span><Icon name={item.icon} />
                {item.desc && <span className="lx-menu__d">{t(item.desc)}</span>}</Link>
              : <button key={item.key} className="lx-menu__item" type="button" role="menuitem" aria-label={t(item.label)} disabled title={t('common.unavailable')}>
                <span className="lx-menu__t">{t(item.label)}</span><Icon name={item.icon} />
                {item.desc && <span className="lx-menu__d">{t(item.desc)}</span>}</button>)}
          </div>}
        </> : module.href ? <Link href={module.href} onClick={closeAll}
          className={`lx-navbtn${active === module.key ? ' is-active' : ''}`} aria-current={active === module.key ? 'page' : undefined}>{t(module.label)}</Link>
          : <button className="lx-navbtn" type="button" disabled title={t('common.unavailable')}>{t(module.label)}</button>}
      </div>)}
    </nav>
    <LanguageSwitcher />
    <div className="lx-userwrap">
      <button className="lx-user lx-user--btn" ref={userButton} type="button" aria-haspopup="menu" aria-expanded={openMenu === 'user'}
        aria-controls="nav-menu-user" onClick={event => toggle('user', event)} onKeyDown={event => triggerKey(event, 'user')}>
        <span className="lx-avatar" aria-hidden="true">{initials}</span>
        <span className="lx-user__meta"><span className="lx-user__name">{user?.fullName || t('common.guest')}</span><span className="lx-user__role">{roleName}</span></span>
        <Icon name="chevron" />
      </button>
      {openMenu === 'user' && <div className="lx-menu lx-menu--user" id="nav-menu-user" role="menu" onKeyDown={menuKey}>
        <button className="lx-menu__item" type="button" role="menuitem" onClick={() => { closeAll(); setProfileOpen(true); }}>
          <Icon name="user" /><span className="lx-menu__t">{t('layout.user.profile')}</span>
        </button>
        <button className="lx-menu__item" type="button" role="menuitem" disabled title={t('common.unavailable')}>
          <Icon name="settings" /><span className="lx-menu__t">{t('layout.user.settings')}</span>
        </button>
        <button className="lx-menu__item" type="button" role="menuitem" onClick={() => { void logout(); closeAll(); }}>
          <Icon name="logout" /><span className="lx-menu__t">{t('layout.user.logout')}</span>
        </button>
      </div>}
    </div>
    {profileOpen && <ProfileModal onClose={() => { setProfileOpen(false); userButton.current?.focus(); }} />}
  </header>;
}

import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, BookOpenCheck, WandSparkles, MessagesSquare } from 'lucide-react';
import { currentLink, navGroups } from './navLinks';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={'study-brand' + (compact ? ' compact' : '')}>
      <span aria-hidden>
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
          <path d="M4 7V5.5H18V7M11 6V20M8 20H14" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M17 20H23" stroke="#a9f0ee" strokeWidth="3" strokeLinecap="round"/>
        </svg>
      </span>
      {!compact && <strong>TypeEnglish <small>AI</small></strong>}
    </div>
  );
}

export function StudyNav({ compact = false, close }: { compact?: boolean; close?: () => void }) {
  const current = currentLink(useLocation().pathname);
  return (
    <nav className={'study-nav' + (compact ? ' compact' : '')} aria-label="学习导航">
      {navGroups.map(group => (
        <div key={group.label}>
          {group.label && !compact && <div className="nav-label">{group.label}</div>}
          {group.links.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} onClick={close} title={compact ? label : undefined}
              aria-label={label} aria-current={current?.to === to ? 'page' : undefined}>
              <Icon size={19} aria-hidden strokeWidth={1.8} />
              {!compact && label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

const shortcuts = [
  { to: '/context/after-twenty-years', icon: BookOpenCheck, name: '语境练习' },
  { to: '/studio', icon: WandSparkles, name: '个性化练习' },
  { to: '/assistant', icon: MessagesSquare, name: '学习助手' },
];

export function StudyRoutes() {
  return (
    <nav aria-label="更多练习" className="practice-page-controls practice-routes">
      {shortcuts.map(({ to, icon: Icon, name }) => (
        <Link key={to} to={to}><Icon size={16} aria-hidden />{name}<ArrowUpRight size={14} aria-hidden /></Link>
      ))}
    </nav>
  );
}

import { Link, useLocation } from 'react-router-dom';
import { Keyboard, ArrowUpRight, BookOpenCheck, WandSparkles, MessagesSquare } from 'lucide-react';
import { navLinks } from './navLinks';

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className={'study-brand' + (compact ? ' compact' : '')}>
      <span aria-hidden>
        <Keyboard size={21} strokeWidth={2} />
      </span>
      {!compact && (
        <strong>
          Type<span>English</span> <small className="rounded bg-ui-accent-soft px-1.5 py-0.5 text-[11px] tracking-normal text-ui-accent">AI 版</small>
        </strong>
      )}
    </div>
  );
}

export function StudyNav({ compact = false, close }: { compact?: boolean; close?: () => void }) {
  const { pathname } = useLocation();
  return (
    <nav className={'study-nav' + (compact ? ' compact' : '')} aria-label="学习导航">
      {navLinks.map(({ to, label, icon: Icon, section }) => {
        const active =
          pathname === to ||
          pathname.startsWith(to + '/') ||
          (to === '/articles' && pathname.startsWith('/context/'));
        return (
          <div key={to}>
            {section && <div className="nav-label">{!compact && section}</div>}
            <Link
              to={to}
              onClick={close}
              title={compact ? label : undefined}
              aria-label={label}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={18} aria-hidden strokeWidth={active ? 2.3 : 1.8} />
              {!compact && label}
            </Link>
          </div>
        );
      })}
    </nav>
  );
}

const routes = [
  {
    to: '/context/after-twenty-years',
    icon: BookOpenCheck,
    name: '语境练习',
    hint: '在《二十年后》里辨词义',
    tone: 'ocean',
  },
  { to: '/studio', icon: WandSparkles, name: '个性化练习', hint: '选 1–5 个词，生成专项题', tone: 'mint' },
  { to: '/assistant', icon: MessagesSquare, name: '学习助手', hint: '查进度，用错词写短文', tone: 'violet' },
];

export function StudyRoutes() {
  return (
    <nav aria-label="更多练习" className="practice-page-controls practice-routes">
      {routes.map(({ to, icon: Icon, name, hint, tone }) => (
        <Link key={to} to={to}>
          <span className={'study-symbol ' + tone}>
            <Icon size={20} aria-hidden />
          </span>
          <span>
            <strong>{name}</strong>
            <small>{hint}</small>
          </span>
          <ArrowUpRight size={16} aria-hidden />
        </Link>
      ))}
    </nav>
  );
}

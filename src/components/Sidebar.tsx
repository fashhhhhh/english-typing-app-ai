import { useEffect, useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Brand, StudyNav } from './StudyNav';

const COLLAPSE_KEY = 'ai_eta_sidebar_collapsed';

/** 左侧垂直导航：可折叠（状态本地持久化） */
export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
    } catch {
      /* 可临时折叠 */
    }
  }, [collapsed]);

  return (
    <aside
      className={`app-nav desktop-nav sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-ui-border bg-ui-surface motion-safe:transition-[width] motion-safe:duration-300 md:flex ${
        collapsed ? 'w-[72px]' : 'w-[218px]'
      }`}
    >
      <Brand compact={collapsed} />
      <StudyNav compact={collapsed} />
      {/* 折叠开关 */}
      <button
        onClick={() => setCollapsed((v) => !v)}
        aria-label={collapsed ? '展开侧栏' : '隐藏侧栏'}
        title={collapsed ? '展开侧栏' : '隐藏侧栏'}
        className="sidebar-toggle"
      >
        {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        {!collapsed && <span>收起侧栏</span>}
      </button>
    </aside>
  );
}

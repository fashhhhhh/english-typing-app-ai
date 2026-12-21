import { useEffect, useId, useRef, useState } from 'react';
import { BookMarked, BookOpenCheck, Keyboard, Menu, MessagesSquare, X } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { Brand, StudyNav } from './StudyNav';
import { navLinks } from './navLinks';

/** 手机顶部栏与导航抽屉。原生对话框负责限制焦点和处理 Escape。 */
export default function MobileNav() {
  const [open, setOpen] = useState(false);
  const drawerId = useId();
  const drawer = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const { pathname, search } = useLocation();

  useEffect(() => {
    drawer.current?.close();
  }, [pathname, search]);

  useEffect(() => {
    if (!open) return;
    const layout = window.matchMedia('(max-width: 767px), (pointer: coarse) and (max-height: 520px)');
    const closeOnDesktop = () => {
      if (!layout.matches) drawer.current?.close();
    };
    layout.addEventListener('change', closeOnDesktop);
    return () => layout.removeEventListener('change', closeOnDesktop);
  }, [open]);

  const current = navLinks.find((link) => pathname === link.to || pathname.startsWith(`${link.to}/`));
  const contextual = pathname.startsWith('/context/');
  const CurrentIcon = contextual ? BookOpenCheck : (current?.icon ?? Keyboard);

  return (
    <>
      <header className="app-nav mobile-topbar sticky top-0 z-30 flex shrink-0 items-center gap-1.5 border-b border-ui-border bg-ui-surface md:hidden">
        <button
          onClick={() => {
            drawer.current?.showModal();
            closeButton.current?.focus({ preventScroll: true });
            setOpen(true);
          }}
          aria-label="打开菜单"
          aria-controls={drawerId}
          aria-expanded={open}
          className="ui-control ui-icon-control"
        >
          <Menu size={20} aria-hidden />
        </button>
        <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-ui-ink">
          <CurrentIcon size={16} className="shrink-0 text-ui-accent" aria-hidden />
          <span className="truncate">{contextual ? '语境练习' : (current?.label ?? 'TypeEnglish')}</span>
          <small className="shrink-0 rounded bg-ui-accent-soft px-1.5 text-ui-accent">AI 版</small>
        </span>
        <div className="ml-auto flex items-center">
          {pathname !== '/wrongbook' && (
            <Link className="ui-control ui-icon-control" to="/wrongbook" aria-label="打开错词本">
              <BookMarked size={18} />
            </Link>
          )}
          {pathname !== '/assistant' && (
            <Link className="ui-control ui-icon-control text-ui-accent" to="/assistant" aria-label="打开学习助手">
              <MessagesSquare size={19} />
            </Link>
          )}
        </div>
      </header>

      <dialog
        id={drawerId}
        ref={drawer}
        aria-label="主导航"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) drawer.current?.close();
        }}
        className="app-nav mobile-drawer bg-ui-surface text-ui-ink"
      >
        <div className="flex min-h-full flex-col">
          <div className="flex items-center pr-3">
            <Brand />
            <button
              ref={closeButton}
              onClick={() => drawer.current?.close()}
              aria-label="关闭菜单"
              className="ui-control ui-icon-control ml-auto"
            >
              <X size={18} aria-hidden />
            </button>
          </div>

          <StudyNav close={() => drawer.current?.close()} />
          <p className="px-4 pb-4 text-xs leading-relaxed text-ui-muted">
            学习记录保存在此浏览器。发送给模型前会请你确认。
          </p>
        </div>
      </dialog>
    </>
  );
}

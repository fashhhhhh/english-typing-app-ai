import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { saveDraft } from '../storage/drafts';

interface Engine {
  hasStarted(): boolean;
  isFinished(): boolean;
  pause(): void;
}

/** 仅在有输入时写草稿，离开路由、刷新和切到后台时立即保存。 */
export function usePracticeDraft(id: string, engine: Engine, serialize: () => unknown, sync: () => void) {
  const latest = useRef(serialize);
  const timer = useRef<number>();
  useLayoutEffect(() => { latest.current = serialize; });
  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (engine.hasStarted() && !engine.isFinished()) saveDraft(id, latest.current());
  }, [engine, id]);

  useEffect(() => {
    const hide = () => {
      if (!document.hidden) return;
      engine.pause();
      sync();
      flush();
    };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hide);
      flush();
    };
  }, [engine, flush, sync]);

  return useCallback(() => {
    if (timer.current === undefined) timer.current = window.setTimeout(flush, 450);
  }, [flush]);
}

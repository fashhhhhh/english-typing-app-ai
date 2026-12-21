import { RefObject, useEffect, useRef, useState } from 'react';

interface TypingViewport {
  open: boolean;
  height: number;
  offsetTop: number;
}

export function useTypingViewport(isTouch: boolean, focused: boolean): TypingViewport {
  const [viewport, setViewport] = useState({ open: false, height: 0, offsetTop: 0 });
  const baseline = useRef({ width: 0, height: 0 });

  useEffect(() => {
    if (!isTouch) return;
    const visual = window.visualViewport;
    const update = () => {
      const height = Math.round(visual?.height ?? window.innerHeight);
      const offsetTop = Math.round(visual?.offsetTop ?? 0);
      const width = window.innerWidth;
      const zoomed = Math.abs((visual?.scale ?? 1) - 1) > 0.03;

      // 双指缩放也会缩小可视区域，但不应触发打字布局。
      if (!zoomed) {
        if (width !== baseline.current.width) baseline.current = { width, height: window.innerHeight };
        baseline.current.height = Math.max(baseline.current.height, height);
      }
      const threshold = Math.min(130, baseline.current.height / 4);
      const open = focused && !zoomed && baseline.current.height - height > threshold;
      setViewport((previous) => (
        previous.open === open && previous.height === height && previous.offsetTop === offsetTop
          ? previous
          : { open, height, offsetTop }
      ));
    };

    update();
    visual?.addEventListener('resize', update);
    visual?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    const timer = focused ? window.setInterval(update, 400) : undefined;
    return () => {
      visual?.removeEventListener('resize', update);
      visual?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [isTouch, focused]);

  return viewport;
}

/** 只在键盘或题目变化时对齐练习区，避免逐个按键打断页面滚动。 */
export function useTypingScroll(
  anchor: RefObject<HTMLElement>,
  { open, height, offsetTop }: TypingViewport,
  sectionIndex: number,
) {
  useEffect(() => {
    if (!open) return;
    const align = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const top = window.visualViewport?.offsetTop ?? offsetTop;
      if (rect.top < top || rect.top > top + 36) {
        window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - top - 8) });
      }
    };
    const frame = window.requestAnimationFrame(align);
    // 补一次检查，覆盖浏览器在键盘动画结束后的自动滚动。
    const timer = window.setTimeout(align, 300);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [anchor, open, height, offsetTop, sectionIndex]);
}

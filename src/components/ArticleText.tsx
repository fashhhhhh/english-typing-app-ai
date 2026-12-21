import { memo, useLayoutEffect, useRef } from 'react';
import { ArticleCharState } from '../engine/articleEngine';

interface ArticleTextProps {
  text: string;
  states: ArticleCharState[];
  cursor: number;
  active: boolean;
  /** 手机键盘弹出后的可视高度 */
  compactHeight?: number;
}

const charClass: Record<ArticleCharState, string> = {
  pending: 'text-ui-muted',
  correct: 'text-ui-ink',
  wrong: 'rounded bg-ui-error-soft text-ui-error underline decoration-wavy',
};

const ArticleChar = memo(function ArticleChar({
  ch,
  state,
  isCursor,
}: {
  ch: string;
  state: ArticleCharState;
  isCursor: boolean;
}) {
  const caret = isCursor
    ? 'before:absolute before:-left-px before:top-[2px] before:h-[calc(100%-4px)] before:w-[2px] before:rounded-full before:bg-ui-accent'
    : '';
  return <span data-article-caret={isCursor || undefined} className={`relative ${charClass[state]} ${caret}`}>{ch}</span>;
});

export default function ArticleText({
  text,
  states,
  cursor,
  active,
  compactHeight,
}: ArticleTextProps) {
  const compact = compactHeight !== undefined;
  const scrollArea = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = scrollArea.current;
    if (!container || (!compact && !active)) return;
    const current = container.querySelector('[data-article-caret]');
    if (!current) return;
    const caret = current.getBoundingClientRect();
    if (!compact) {
      if (caret.bottom > window.innerHeight - 28 || caret.top < 64) current.scrollIntoView({block: 'center'});
      return;
    }
    const bounds = container.getBoundingClientRect();
    if (caret.bottom > bounds.bottom - 10) {
      container.scrollTop += caret.bottom - bounds.bottom + 10;
    } else if (caret.top < bounds.top + 10) {
      container.scrollTop += caret.top - bounds.top - 10;
    }
  }, [active, compact, compactHeight, cursor, text]);

  return (
    <div
      ref={scrollArea}
      className={`ui-card cursor-text select-none ${compact ? 'article-typing-text overflow-y-auto overscroll-contain p-2.5' : 'p-4 sm:p-8'}`}
    >
      <p
        data-testid="article-text"
        lang="en"
        className={`whitespace-pre-wrap break-words font-mono [overflow-wrap:anywhere] ${
          compact ? 'text-[15px] leading-[1.55]' : 'text-base leading-[1.8] sm:text-[19px] sm:leading-[1.9]'
        }`}
      >
        {text.split('').map((ch, i) => (
          <ArticleChar key={i} ch={ch} state={states[i] ?? 'pending'} isCursor={i === cursor} />
        ))}
      </p>
    </div>
  );
}

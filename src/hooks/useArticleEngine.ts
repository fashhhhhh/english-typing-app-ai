import { useCallback, useEffect, useRef, useState } from 'react';
import { ArticleEngine, ArticleSnapshot, isArticleDraft } from '../engine/articleEngine';
import { readDraft } from '../storage/drafts';
import { usePracticeDraft } from './usePracticeDraft';

export interface ArticleHandlers {
  onKey?: () => void;
  onError?: () => void;
  onParagraphComplete?: () => void;
  onArticleComplete?: (snapshot: ArticleSnapshot) => void;
}

/** 将 ArticleEngine 桥接到 React：维护快照并节流刷新统计 */
export function useArticleEngine(paragraphs: string[], handlers: ArticleHandlers, draftId: string) {
  const [engine] = useState(() => new ArticleEngine(paragraphs, readDraft(draftId, isArticleDraft)));
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const [snapshot, setSnapshot] = useState<ArticleSnapshot>(() => engine.getSnapshot());

  const sync = useCallback(() => setSnapshot(engine.getSnapshot()), [engine]);
  const dirty = usePracticeDraft(draftId, engine, () => engine.getDraft(), sync);

  useEffect(() => {
    if (!snapshot.started || snapshot.finished || snapshot.paused) return;
    const timer = window.setInterval(sync, 250);
    return () => window.clearInterval(timer);
  }, [snapshot.started, snapshot.finished, snapshot.paused, sync]);

  const inputChar = useCallback(
    (char: string) => {
      const result = engine.input(char);
      if (result === 'ignored') return;
      dirty();
      if (result === 'correct' || result === 'paragraph-complete') {
        handlersRef.current.onKey?.();
      }
      if (result === 'wrong') handlersRef.current.onError?.();
      if (result === 'paragraph-complete') handlersRef.current.onParagraphComplete?.();
      if (result === 'article-complete') {
        handlersRef.current.onArticleComplete?.(engine.getSnapshot());
      }
      sync();
    },
    [engine, sync, dirty],
  );

  const finishEarly = useCallback(() => {
    if (!engine.finish()) return;
    sync();
    handlersRef.current.onArticleComplete?.(engine.getSnapshot());
  }, [engine, sync]);

  const backspace = useCallback(() => {
    engine.backspace();
    dirty();
    sync();
  }, [engine, sync, dirty]);

  /** 暂停 / 继续 */
  const togglePause = useCallback(() => {
    if (engine.isPaused()) engine.resume();
    else engine.pause();
    dirty();
    sync();
  }, [engine, sync, dirty]);

  return { snapshot, inputChar, backspace, finishEarly, togglePause };
}

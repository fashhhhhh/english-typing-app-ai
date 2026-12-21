import { useCallback, useEffect, useRef, useState } from 'react';
import { FollowEngine, FollowResult, FollowSnapshot, FollowWord, WordDraft } from '../engine/followEngine';
import { AppSettings, WordMode } from '../storage/types';
import { usePracticeDraft } from './usePracticeDraft';

export interface FollowHandlers {
  /** 正确按键 */
  onKey?: () => void;
  /** 输入错误 */
  onError?: () => void;
  /** 完成一个单词 */
  onWordComplete?: () => void;
  /** 完成整章 */
  onChapterComplete: (result: FollowResult) => void;
}

const RESET_DELAY_MS = 320;

/**
 * 将 FollowEngine 桥接到 React：维护快照、错误重置、计时刷新。
 * 换章时由父组件重新挂载。切换显示模式和追加单词共用当前引擎。
 */
export function useFollowEngine(
  initialWords: FollowWord[],
  handlers: FollowHandlers,
  options: { draftId: string; draft?: WordDraft; mode: WordMode; infinite: boolean; retryOnly: boolean; correction: AppSettings['correction'] },
) {
  const [engine] = useState(() => new FollowEngine(initialWords, options.draft));
  const { mode, infinite, retryOnly, correction } = options;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const resetTimer = useRef<number | null>(null);
  const [snapshot, setSnapshot] = useState<FollowSnapshot>(() => engine.getSnapshot());

  const sync = useCallback(() => setSnapshot(engine.getSnapshot()), [engine]);

  const dirty = usePracticeDraft(options.draftId, engine, () => engine.getDraft(mode, infinite, retryOnly), sync);
  const previous = useRef(mode);
  useEffect(() => {
    if (previous.current === mode) return;
    if (previous.current !== 'dictation' && previous.current !== 'listen') {
      engine.noteHint();
      sync();
    }
    previous.current = mode;
    dirty();
  }, [mode, engine, dirty, sync]);

  const reveal = () => {
    engine.reveal(mode);
    dirty();
    sync();
  };

  const clearResetTimer = useCallback(() => {
    if (resetTimer.current === null) return;
    window.clearTimeout(resetTimer.current);
    resetTimer.current = null;
  }, []);

  // 打字进行中刷新计时/WPM（暂停时不刷新，用时也不增长）
  useEffect(() => {
    if (!snapshot.started || snapshot.finished || snapshot.paused) return;
    const timer = window.setInterval(sync, 250);
    return () => window.clearInterval(timer);
  }, [snapshot.started, snapshot.finished, snapshot.paused, sync]);

  // 卸载时清理未触发的"整词重置"定时器，避免访问已卸载的引擎
  useEffect(() => clearResetTimer, [clearResetTimer]);

  const inputChar = useCallback(
    (char: string) => {
      const result = engine.input(char, mode, correction);
      if (result === 'ignored') return;
      dirty();
      switch (result) {
        case 'letter-correct':
          handlersRef.current.onKey?.();
          break;
        case 'letter-wrong':
          handlersRef.current.onError?.();
          // 错误提示后按纠错设置恢复输入
          clearResetTimer();
          resetTimer.current = window.setTimeout(() => {
            resetTimer.current = null;
            engine.clearWrongInput();
            sync();
          }, RESET_DELAY_MS);
          break;
        case 'word-skipped':
          handlersRef.current.onError?.();
          break;
        case 'word-complete':
          handlersRef.current.onWordComplete?.();
          break;
        case 'chapter-complete':
          handlersRef.current.onWordComplete?.();
          handlersRef.current.onChapterComplete(engine.getResult());
          break;
      }
      sync();
    },
    [clearResetTimer, engine, sync, mode, correction, dirty],
  );

  const skipWord = useCallback(
    (direction: 'prev' | 'next') => {
      if (!engine.skipWord(direction, mode)) return;
      clearResetTimer();
      dirty();
      if (engine.isFinished()) handlersRef.current.onChapterComplete(engine.getResult());
      sync();
    },
    [clearResetTimer, engine, sync, mode, dirty],
  );

  const finishEarly = useCallback(() => {
    if (!engine.finish()) return;
    clearResetTimer();
    sync();
    handlersRef.current.onChapterComplete(engine.getResult());
  }, [clearResetTimer, engine, sync]);

  /** 追加后续单词（无限练习） */
  const appendWords = useCallback(
    (more: FollowWord[]) => {
      if (engine.isFinished()) return false;
      engine.appendWords(more);
      dirty();
      sync();
      return true;
    },
    [engine, sync, dirty],
  );

  /** 暂停 / 继续 */
  const togglePause = useCallback(() => {
    if (engine.isPaused()) engine.resume();
    else engine.pause();
    dirty();
    sync();
  }, [engine, sync, dirty]);

  return { snapshot, reveal, inputChar, skipWord, finishEarly, appendWords, togglePause };
}

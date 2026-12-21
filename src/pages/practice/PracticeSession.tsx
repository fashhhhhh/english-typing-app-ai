import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardOff, Pause, Play, RefreshCw, SkipForward, Square } from 'lucide-react';
import PauseOverlay from '../../components/PauseOverlay';
import WordPanel from '../../components/WordPanel';
import SpeedBar from '../../components/SpeedBar';
import TypingPad from '../../components/TypingPad';
import { useFollowEngine } from '../../hooks/useFollowEngine';
import { shouldIgnoreTypingKey, useTypingKeyboard } from '../../hooks/useTypingKeyboard';
import { useTypingScroll, useTypingViewport } from '../../hooks/useVisualViewport';
import { FollowResult, FollowWord, WordDraft } from '../../engine/followEngine';
import { AppSettings, WordMode } from '../../storage/types';
import { speakEnglish } from '../../services/speech';
import {
  playErrorTone,
  playFinishJingle,
  playKeyClick,
  playWordChime,
} from '../../services/sounds';

interface PracticeSessionProps {
  words: FollowWord[];
  mode: WordMode;
  preferences: AppSettings;
  draft?: WordDraft;
  draftId: string;
  retryOnly: boolean;
  onStarted: () => void;
  /** 结算后冻结键盘输入 */
  frozen?: boolean;
  /** 无限练习：不设章节长度，随时可结束结算 */
  infinite: boolean;
  sound: boolean;
  autoSpeak: boolean;
  /** 无限练习时按需取下一批单词 */
  fetchMore?: (exclude: Set<string>) => Promise<FollowWord[]>;
  /** 整章完成 / 手动结束 */
  onComplete: (result: FollowResult) => void;
  onRestart: () => void;
  mobileOptions: ReactNode;
}

export default function PracticeSession({
  words: initialWords,
  mode, preferences, draft, draftId, retryOnly, onStarted,
  frozen = false,
  infinite,
  sound,
  autoSpeak,
  fetchMore,
  onComplete,
  onRestart,
  mobileOptions,
}: PracticeSessionProps) {
  const [answerIndex, setAnswerIndex] = useState<number | null>(null);
  const [seen] = useState(() => new Set(initialWords.map(w => w.word.toLowerCase())));
  const hidden = mode !== 'follow';
  const [audioError, setAudioError] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);


  const { snapshot, reveal, inputChar, skipWord, finishEarly, appendWords, togglePause } = useFollowEngine(
    initialWords,
    {
      onKey: () => {
        if (sound) playKeyClick();
      },
      onError: () => {
        if (sound) playErrorTone();
      },
      onWordComplete: () => {
        if (sound) playWordChime();
      },
      onChapterComplete: (final) => {
        if (sound) playFinishJingle();
        onComplete(final);
      },
    },
    { mode, draft, draftId, infinite, retryOnly, correction: preferences.correction },
  );

  useEffect(() => {
    if (snapshot.started && !snapshot.finished) onStarted();
  }, [snapshot.started, snapshot.finished, onStarted]);

  const showAnswer = hidden && answerIndex === snapshot.wordIndex;
  const inputFrozen = frozen || snapshot.finished || snapshot.paused;

  // 移动端：隐藏输入垫接管虚拟键盘（桌面端不渲染）
  const { inputRef, focus, isTouch, focused } = useTypingKeyboard({ onChar: inputChar, frozen: inputFrozen });

  const viewport = useTypingViewport(isTouch, focused);
  const keyboardOpen = viewport.open;
  const shortViewport = keyboardOpen && viewport.height < 260;
  const wordRef = useRef<HTMLDivElement>(null);
  useTypingScroll(wordRef, viewport, snapshot.wordIndex);

  /**
   * 点击练习区唤起手机键盘。
   * 用 click 而不是 pointerup：触摸会依次派发 pointerup → mousedown → click，
   * 若在 pointerup 里聚焦，随后的 mousedown 会立刻把焦点抢回 body。
   */
  const handleAreaClick = (e: React.MouseEvent) => {
    if (!isTouch || inputFrozen) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, label, [role=listbox]')) return;
    focus();
  };

  useEffect(() => {
    setAnswerIndex(null);
  }, [snapshot.wordIndex, mode]);

  // 无限练习：接近词表末尾时自动补充下一批
  const needsMore = infinite && snapshot.wordIndex >= snapshot.stats.totalWords - 5;
  useEffect(() => {
    if (!needsMore || !fetchMore || snapshot.finished) return;
    let cancelled = false;
    setLoadFailed(false);
    void (async () => {
      let more = await fetchMore(seen);
      const cycle = !more.length;
      if (cycle && !cancelled) more = await fetchMore(new Set());
      if (cancelled || !more.length || !appendWords(more)) return;
      if (cycle) seen.clear();
      for (const w of more) seen.add(w.word.toLowerCase());
    })()
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [needsMore, fetchMore, snapshot.finished, snapshot.stats.totalWords, appendWords, loadAttempt, seen]);

  const speak = useCallback(() => {
    setAudioError(false);
    speakEnglish(snapshot.word, 0.92, () => setAudioError(true), preferences.phonetics === 'uk');
  }, [snapshot.word, preferences.phonetics]);
  const audioPrompt = mode === 'listen' || (hidden && snapshot.label === '暂无释义');
  const shouldSpeak = audioPrompt || (mode === 'follow' && autoSpeak && snapshot.started);
  useEffect(() => {
    setAudioError(false);
    if (shouldSpeak && !inputFrozen) speak();
    return () => window.speechSynthesis?.cancel();
  }, [shouldSpeak, inputFrozen, speak, snapshot.wordIndex, mode]);

  // 全局键盘监听：直接捕获按键，无需输入框
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (frozen || snapshot.finished || shouldIgnoreTypingKey(e)) return;
      if (e.key === 'Escape') {
        if (!snapshot.started) return;
        e.preventDefault();
        togglePause();
        return;
      }
      if (snapshot.paused) return;
      if (e.ctrlKey && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        skipWord(e.key === 'ArrowLeft' ? 'prev' : 'next');
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'j') {
        if (hidden && !showAnswer && !audioPrompt) return;
        e.preventDefault();
        speak();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1 && (e.key !== ' ' || snapshot.started)) {
        e.preventDefault();
        inputChar(e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inputChar, skipWord, togglePause, frozen, hidden, showAnswer, audioPrompt, speak, snapshot.started, snapshot.paused, snapshot.finished]);

  return (
    <div
      onClick={handleAreaClick}
      onPointerDown={(event) => {
        if (keyboardOpen && (event.target as Element).closest('button')) event.preventDefault();
      }}
      data-immersive={preferences.immersive && snapshot.started && !inputFrozen}
      data-keyboard-open={keyboardOpen}
      className={`relative grid w-full items-start ${keyboardOpen ? 'gap-1.5' : 'gap-4 xl:grid-cols-[minmax(0,1fr)_15rem] xl:gap-5'}`}
    >
      {isTouch && <TypingPad inputRef={inputRef} />}

      <div className={`grid min-w-0 ${keyboardOpen ? 'gap-1' : 'gap-3'}`}>
        <div ref={wordRef} className="min-w-0">
          <WordPanel
            snapshot={snapshot}
            mode={mode}
            phonetics={preferences.phonetics}
            correction={preferences.correction}
            audioError={audioError}
            showAnswer={showAnswer}
            infinite={infinite}
            startHint={isTouch ? '轻点练习区，调出键盘' : '输入第一个字母开始'}
            ready={isTouch && focused && !frozen}
            compact={keyboardOpen}
            onSpeak={() => {
              speak();
              if (keyboardOpen) focus();
            }}
            onToggleAnswer={() => {
              if (!showAnswer) reveal();
              setAnswerIndex(showAnswer ? null : snapshot.wordIndex);
              if (isTouch) focus();
            }}
            onHideKeyboard={shortViewport ? () => inputRef.current?.blur() : undefined}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {keyboardOpen && !shortViewport && (
            <button onClick={() => inputRef.current?.blur()} aria-label="收起键盘" className="ui-control ui-control-outline ui-icon-control mr-auto">
              <KeyboardOff size={17} aria-hidden />
            </button>
          )}
          {!keyboardOpen && (
            <div className="mr-auto flex items-center gap-2 sm:hidden">
              <button
                onClick={onRestart}
                title={infinite ? '换一批' : '下一组'}
                aria-label={infinite ? '换一批' : '下一组'}
                className="ui-control ui-control-outline ui-icon-control"
              >
                <RefreshCw size={15} aria-hidden />
              </button>
              {mobileOptions}
            </div>
          )}
          <button
            aria-label="跳过本词"
            title="跳过并加入待巩固"
            onClick={() => skipWord('next')}
            disabled={inputFrozen}
            className="ui-control ui-control-outline w-11 px-0 sm:w-auto sm:px-3"
          >
            <SkipForward size={15} aria-hidden /><span className="hidden sm:inline">跳过</span>
          </button>
          <button
            onClick={() => {
              const resuming = snapshot.paused;
              togglePause();
              if (resuming) focus();
            }}
            disabled={!snapshot.started || snapshot.finished}
            title={snapshot.paused ? '继续练习（Esc）' : '暂停练习（Esc）'}
            className="ui-control ui-control-outline max-[430px]:w-11 max-[430px]:px-0"
          >
            {snapshot.paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
            <span className="max-[430px]:sr-only">{snapshot.paused ? '继续' : '暂停'}</span>
          </button>
          <button
            onClick={finishEarly}
            disabled={!snapshot.started || snapshot.finished}
            title="随时结束本组并结算成绩"
            className="ui-control ui-control-outline max-[359px]:px-2"
          >
            <Square size={13} aria-hidden />
            <span><span className="max-[359px]:sr-only">结束并</span>结算</span>
          </button>
        </div>
        {loadFailed && !snapshot.finished && (
          <p className="text-sm text-ui-muted" role="status">
            下一批词未加载。<button className="font-medium text-ui-accent underline" onClick={() => setLoadAttempt((n) => n + 1)}>重试</button>
          </p>
        )}
      </div>

      {!shortViewport && <div className="practice-stats grid min-w-0 content-start gap-4">
        <SpeedBar stats={snapshot.stats} compact={keyboardOpen} panel />
        {!isTouch && !keyboardOpen && (
          <section aria-label="键盘快捷键" className="hidden rounded-2xl border border-ui-border bg-ui-subtle p-4 text-xs text-ui-muted xl:block">
            <h2 className="mb-3 text-sm font-semibold text-ui-ink">键盘快捷键</h2>
            <ul className="grid gap-2.5">
              <li className="flex items-center justify-between gap-2"><span>暂停 / 继续</span><kbd className="rounded-md border border-ui-border bg-ui-surface px-1.5 py-0.5">Esc</kbd></li>
              {(!hidden || mode === 'listen') && <li className="flex items-center justify-between gap-2"><span>朗读单词</span><kbd className="rounded-md border border-ui-border bg-ui-surface px-1.5 py-0.5">Ctrl + J</kbd></li>}
              <li className="flex items-center justify-between gap-2"><span>切换单词</span><kbd className="rounded-md border border-ui-border bg-ui-surface px-1.5 py-0.5">Ctrl + Shift + ←/→</kbd></li>
            </ul>
          </section>
        )}
      </div>}

      {/* 暂停浮层 */}
      {!frozen && !snapshot.finished && snapshot.paused && (
        <PauseOverlay
          onResume={() => {
            togglePause();
            focus();
          }}
        />
      )}
    </div>
  );
}

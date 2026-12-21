import { CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyboardOff, Pause, Play, Square, Volume2 } from 'lucide-react';
import ArticleText from '../../components/ArticleText';
import PauseOverlay from '../../components/PauseOverlay';
import TypingPad from '../../components/TypingPad';
import SpeedBar from '../../components/SpeedBar';
import ChapterProgress from '../../components/ChapterProgress';
import { useArticleEngine } from '../../hooks/useArticleEngine';
import { shouldIgnoreTypingKey, useTypingKeyboard } from '../../hooks/useTypingKeyboard';
import { useTypingScroll, useTypingViewport } from '../../hooks/useVisualViewport';
import { ArticleSnapshot } from '../../engine/articleEngine';
import { ArticleParagraph } from '../../services/articleService';
import { speakEnglish } from '../../services/speech';
import { playErrorTone, playFinishJingle, playKeyClick } from '../../services/sounds';

interface ArticleSessionProps {
  paragraphs: ArticleParagraph[];
  draftId: string;
  immersive: boolean;
  sound: boolean;
  autoSpeak: boolean;
  defaultShowZh: boolean;
  frozen?: boolean;
  onComplete: (snapshot: ArticleSnapshot) => void;
}

export default function ArticleSession({
  paragraphs,
  draftId,
  immersive,
  sound,
  autoSpeak,
  defaultShowZh,
  frozen = false,
  onComplete,
}: ArticleSessionProps) {
  const [showZh, setShowZh] = useState(defaultShowZh);
  const snapshotRef = useRef<ArticleSnapshot | null>(null);

  const { snapshot, inputChar, backspace, finishEarly, togglePause } = useArticleEngine(
    paragraphs.map((paragraph) => paragraph.en),
    {
      onKey: () => {
        if (sound) playKeyClick();
      },
      onError: () => {
        if (sound) playErrorTone();
      },
      onArticleComplete: (final) => {
        if (sound) playFinishJingle();
        onComplete(final);
      },
    },
    draftId,
  );

  snapshotRef.current = snapshot;

  const inputFrozen = frozen || snapshot.finished || snapshot.paused;
  const { inputRef, focus, isTouch, focused } = useTypingKeyboard({
    onChar: inputChar,
    onBackspace: backspace,
    frozen: inputFrozen,
  });

  const viewport = useTypingViewport(isTouch, focused);
  const keyboardOpen = viewport.open;
  const shortViewport = keyboardOpen && viewport.height < 300;
  const keyboardButtonInHeader = keyboardOpen && viewport.height < 230;
  const sessionRef = useRef<HTMLDivElement>(null);
  useTypingScroll(sessionRef, viewport, snapshot.paragraphIndex);

  const currentZh = paragraphs[snapshot.paragraphIndex]?.zh ?? '';
  const readAloud = useCallback(() => speakEnglish(snapshot.paragraphText), [snapshot.paragraphText]);

  useEffect(() => {
    if (!autoSpeak || !snapshot.started || snapshot.finished || snapshot.paused) return;
    speakEnglish(snapshot.paragraphText);
    // 每进入一个新段落时朗读一次。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot.paragraphIndex, snapshot.started]);
  useEffect(() => {
    if (snapshot.paused || snapshot.finished) window.speechSynthesis?.cancel();
  }, [snapshot.paused, snapshot.finished]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (frozen || snapshotRef.current?.finished || shouldIgnoreTypingKey(event)) return;
      if (event.key === 'Escape') {
        if (snapshotRef.current?.started) {
          event.preventDefault();
          togglePause();
        }
        return;
      }
      if (event.ctrlKey && event.key.toLowerCase() === 'j') {
        event.preventDefault();
        readAloud();
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Backspace') {
        event.preventDefault();
        backspace();
        return;
      }
      if (event.key.length === 1) {
        event.preventDefault();
        inputChar(event.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inputChar, backspace, readAloud, togglePause, frozen]);

  const hideKeyboardButton = (
    <button onClick={() => inputRef.current?.blur()} aria-label="收起键盘" className="ui-control ui-control-outline ui-icon-control mr-auto">
      <KeyboardOff size={17} aria-hidden />
    </button>
  );

  return (
    <div
      ref={sessionRef}
      onClick={(event) => {
        if (isTouch && !inputFrozen && !(event.target as Element).closest('button, a, input, select, label')) focus();
      }}
      onPointerDown={(event) => {
        if (keyboardOpen && (event.target as Element).closest('button')) event.preventDefault();
      }}
      data-immersive={immersive && snapshot.started && !snapshot.paused && !snapshot.finished}
      data-keyboard-open={keyboardOpen}
      data-short-viewport={shortViewport}
      data-translation={showZh}
      style={keyboardOpen ? { '--typing-height': `${viewport.height}px` } as CSSProperties : undefined}
      className={`article-session relative grid min-w-0 ${keyboardOpen ? 'gap-1.5' : 'gap-3 sm:gap-4'}`}
    >
      {isTouch && <TypingPad inputRef={inputRef} />}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <span className="rounded-lg bg-ui-accent-soft px-2.5 py-1 text-xs font-semibold tabular-nums text-ui-accent sm:text-sm">
          第 {snapshot.paragraphIndex + 1} / {snapshot.stats.totalWords} 段
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={event => { setShowZh(value => !value); event.currentTarget.blur(); }} aria-pressed={showZh} className="ui-control ui-control-outline px-2.5">
            {showZh ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />}
            中文对照
          </button>
          <button onClick={event => { readAloud(); event.currentTarget.blur(); }} aria-label="朗读本段" className="ui-control ui-control-outline ui-icon-control">
            <Volume2 size={16} aria-hidden />
          </button>
          {keyboardButtonInHeader && hideKeyboardButton}
        </div>
      </div>
      <ChapterProgress progress={snapshot.stats.progress} />

      {showZh && (
        <section aria-label="本段中文" className={`rounded-2xl border border-ui-border bg-ui-subtle ${keyboardOpen ? 'px-2.5 py-1.5' : 'p-4 sm:p-5'}`}>
          <h2 className="text-xs font-medium text-ui-accent">本段中文</h2>
          <p className={`article-translation mt-1 break-words text-sm leading-relaxed text-ui-ink [overflow-wrap:anywhere] ${keyboardOpen ? 'overflow-y-auto overscroll-contain' : 'sm:text-base'}`}>
            {currentZh}
          </p>
        </section>
      )}
      <ArticleText text={snapshot.paragraphText} states={snapshot.states} cursor={snapshot.cursor}
        active={snapshot.started && !inputFrozen} compactHeight={keyboardOpen ? viewport.height : undefined} />

      {snapshot.states[snapshot.cursor] === 'wrong' && (
        <p role="status" className="text-sm text-ui-error">
          请输入 {snapshot.paragraphText[snapshot.cursor] === ' ' ? '空格' : '「' + snapshot.paragraphText[snapshot.cursor] + '」'}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {keyboardOpen && !keyboardButtonInHeader && hideKeyboardButton}
        <button
          onClick={(event) => {
            event.currentTarget.blur();
            const resuming = snapshot.paused;
            togglePause();
            if (resuming) focus();
          }}
          disabled={!snapshot.started || snapshot.finished}
          title={snapshot.paused ? '继续' : '暂停'}
          className="ui-control ui-control-outline"
        >
          {snapshot.paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
          {snapshot.paused ? '继续' : '暂停'}
        </button>
        <button onClick={finishEarly} disabled={!snapshot.started || snapshot.finished} title="随时结束并结算成绩" className="ui-control ui-control-outline">
          <Square size={13} aria-hidden />
          结束并结算
        </button>
      </div>

      {!shortViewport && <SpeedBar stats={snapshot.stats} compact={keyboardOpen} />}
      {!keyboardOpen && (
        <p className="px-2 text-center text-xs leading-relaxed text-ui-muted">
          {snapshot.started
            ? isTouch
              ? '输错会停在原处，改正即可继续 · 空格与标点都要输入'
              : '输错会停在原处，改正即可继续 · Esc 暂停/继续 · Backspace 退格 · Ctrl + J 朗读本段'
            : isTouch
              ? '轻点正文，调出键盘'
              : '按任意键开始跟打（大小写不敏感）'}
        </p>
      )}

      {!frozen && !snapshot.finished && snapshot.paused && (
        <PauseOverlay onResume={() => {
          togglePause();
          focus();
        }} />
      )}
    </div>
  );
}

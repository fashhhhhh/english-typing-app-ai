import { memo } from 'react';
import { CircleAlert, Eye, EyeOff, Keyboard, KeyboardOff, Volume2 } from 'lucide-react';
import { FollowSnapshot, letterVisible, LetterState } from '../engine/followEngine';
import { displayChar } from '../engine/stats';
import { AppSettings, WordMode } from '../storage/types';
import { maskMeaning } from '../services/corpusService';
import Phonetics from './Phonetics';
import ChapterProgress from './ChapterProgress';

interface WordPanelProps {
  snapshot: FollowSnapshot;
  mode: WordMode;
  correction: AppSettings['correction'];
  phonetics: AppSettings['phonetics'];
  audioError: boolean;
  /** 显示当前词的完整答案 */
  showAnswer: boolean;
  /** 无限练习：词序只显示当前第几词 */
  infinite?: boolean;
  /** 未开始时的输入提示 */
  startHint?: string;
  /** 手机已调出键盘 */
  ready?: boolean;
  /** 键盘弹出、竖向空间紧张时的紧凑排版 */
  compact?: boolean;
  onSpeak: () => void;
  onToggleAnswer: () => void;
  onHideKeyboard?: () => void;
}

const letterClass: Record<LetterState, string> = {
  normal: 'text-ui-ink',
  correct: 'text-ui-success',
  wrong: 'text-ui-error underline decoration-2 underline-offset-4',
};

const Letter = memo(function Letter({ ch, state }: { ch: string; state: LetterState }) {
  return (
    <span data-letter-state={state} className={`whitespace-pre motion-safe:transition-colors ${letterClass[state]}`}>
      {ch}
    </span>
  );
});

export default function WordPanel({
  snapshot,
  mode,
  correction,
  phonetics,
  audioError,
  showAnswer,
  infinite = false,
  startHint = '输入第一个字母开始',
  ready = false,
  compact = false,
  onSpeak,
  onToggleAnswer,
  onHideKeyboard,
}: WordPanelProps) {
  const hidden = mode !== 'follow';
  const listening = mode === 'listen' || (hidden && snapshot.label === '暂无释义');
  const letters = snapshot.word.split('');

  const len = snapshot.word.length;
  const sizeClass =
    compact
      ? len > 14 ? 'text-[22px]' : 'text-[32px]'
      : len > 14
      ? 'text-[23px] sm:text-[40px] lg:text-[48px]'
      : len > 10
        ? 'text-[30px] sm:text-[48px] lg:text-[58px]'
        : 'text-[38px] sm:text-[56px] lg:text-[68px]';

  const visibleLetter = (ch: string, i: number) => {
    if (showAnswer || snapshot.letterStates[i] === 'correct' || letterVisible(mode, i, ch)) return ch;
    return '_';
  };
  const showCaret = !snapshot.finished && !snapshot.hasWrong;
  const count = infinite ? `第 ${snapshot.wordIndex + 1} 词` : `${snapshot.wordIndex + 1} / ${snapshot.stats.totalWords}`;
  const help = mode === 'gap' || mode === 'initial' ? '输入完整单词，含已显示的字母'
    : snapshot.helped && hidden ? '本词已用提示' : correction === 'letter' ? '输错后原位改正' : '打错后重打当前单词';
  const mistake = snapshot.mistake;
  const error = mistake ? `第 ${mistake.index + 1} 位输入了 ${displayChar(mistake.typed)}${!hidden || showAnswer ? '，应为 ' + displayChar(mistake.expected) : ''}` : '';
  const status = snapshot.finished ? '本组已结束'
    : error ? `${error} · ${snapshot.wrongCountInWord}/4`
    : showAnswer ? '看过答案的词会保留复习'
    : hidden && snapshot.helped && (mode === 'dictation' || mode === 'listen') ? '本词已用提示，不计为独立拼对'
    : !snapshot.started && mode !== 'gap' && mode !== 'initial' ? ready ? '键盘已就绪' : startHint
    : snapshot.wrongCountInWord > 0 ? `该词已错 ${snapshot.wrongCountInWord} 次，错满 4 次跳过`
    : help;
  const StatusIcon = snapshot.wrongCountInWord > 0 ? CircleAlert : Keyboard;
  const statusColor = snapshot.wrongCountInWord > 0 ? 'text-ui-error' : 'text-ui-muted';
  const actions = (
    <div className="ml-auto flex shrink-0 gap-1">
      {hidden && !snapshot.finished && (
        <button onClick={onToggleAnswer} aria-pressed={showAnswer} className="ui-control ui-control-outline gap-1.5 text-xs sm:text-sm">
          {showAnswer ? <EyeOff size={15} aria-hidden /> : <Eye size={15} aria-hidden />}
          {showAnswer ? '隐藏答案' : '查看答案'}
        </button>
      )}
      {(!hidden || showAnswer || (listening && compact)) && (
        <button onClick={onSpeak} title="朗读单词（Ctrl + J）" aria-label="朗读单词" className="ui-control rounded-full bg-ui-accent-soft text-ui-accent ui-icon-control">
          <Volume2 size={19} aria-hidden />
        </button>
      )}
      {onHideKeyboard && (
        <button onClick={onHideKeyboard} aria-label="收起键盘" className="ui-control ui-control-outline ui-icon-control">
          <KeyboardOff size={17} aria-hidden />
        </button>
      )}
    </div>
  );

  return (
    <section aria-label="打字练习区" className={`ui-card practice-word-card flex min-w-0 flex-col ${compact ? 'p-2.5' : 'p-4 sm:p-7'}`}>
      <header className={`grid ${compact ? 'gap-1.5' : 'gap-2.5'}`}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-ui-muted sm:text-sm">
          <span className={onHideKeyboard && hidden ? 'sr-only' : ''}>{snapshot.retry ? '再练一次' : snapshot.review ? '到期复习' : infinite ? `已完成 ${snapshot.stats.correctWords} 词` : '本组进度'}</span>
          <span className={`rounded-md bg-ui-accent-soft px-2.5 py-1 font-semibold tabular-nums text-ui-accent ${onHideKeyboard ? '' : 'ml-auto'}`}>
            {count}
          </span>
          {onHideKeyboard && actions}
        </div>
        {!infinite && <ChapterProgress progress={snapshot.stats.progress} />}
      </header>

      <div className={`flex min-w-0 flex-col items-center justify-center ${compact ? 'gap-1.5 py-1' : 'min-h-[10.25rem] gap-3 py-6 sm:min-h-[clamp(15rem,34vh,23rem)] sm:gap-4'}`}>
        {listening && !showAnswer && !compact && (
          <button className="ui-control bg-ui-accent-soft text-ui-accent" onClick={onSpeak}>
            <Volume2 size={18} aria-hidden /> 播放发音
          </button>
        )}
        <div
          data-testid="word-display"
          lang="en"
          className={`flex max-w-full flex-wrap items-center justify-center font-mono font-semibold leading-tight tracking-tight ${hidden && !showAnswer ? 'gap-x-[0.08em]' : ''} ${sizeClass} ${
            snapshot.hasWrong ? 'motion-safe:animate-shake' : ''
          }`}
        >
          {letters.map((ch, i) => (
            <span key={`${i}-${ch}`} className="relative inline-flex">
              {showCaret && i === snapshot.cursor && (
                <span aria-hidden className="absolute -left-1 bottom-[14%] top-[14%] w-[2px] rounded-full bg-ui-accent" />
              )}
              <Letter
                ch={visibleLetter(ch, i)}
                state={snapshot.letterStates[i] ?? 'normal'}
              />
            </span>
          ))}
        </div>
        {(!hidden || showAnswer) && !compact && <Phonetics word={snapshot.word} accent={phonetics} />}
        {(!listening || showAnswer || audioError) && (
          <p data-testid="word-meaning" className={`max-w-full text-center text-sm leading-relaxed text-ui-muted [overflow-wrap:anywhere] sm:text-lg ${compact ? 'max-h-[3.375rem] overflow-y-auto' : ''}`}>
            {hidden && !showAnswer ? maskMeaning(snapshot.label, snapshot.word) : snapshot.label}
            {hidden && !showAnswer && snapshot.clue && <span className="ml-1 text-xs text-ui-accent">同义辨析 · {snapshot.clue}</span>}
          </p>
        )}
        {audioError && <p role="alert" className="text-center text-xs text-ui-error">语音不可用，请重听或切换练习模式</p>}
      </div>

      <div className={`flex items-center justify-between gap-2 border-t border-ui-border ${onHideKeyboard ? 'pt-1' : compact ? 'min-h-11 pt-0.5' : 'min-h-11 pt-3'}`}>
        <p className={`flex items-start gap-2 text-xs leading-relaxed sm:text-sm ${statusColor} ${onHideKeyboard && !mistake ? 'sr-only' : ''}`} role="status">
          <StatusIcon size={15} className="mt-0.5 hidden shrink-0 sm:block" aria-hidden />
          {status}
        </p>
        {!onHideKeyboard && actions}
      </div>

    </section>
  );
}

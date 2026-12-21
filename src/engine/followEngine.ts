import { WORD_MODES, type WordAnswer, type WordMode, type Outcome } from '../storage/types.ts';
import { isObject, validMistake } from '../storage/schema.ts';
import { matches } from './characters.ts';
import { gradeOnce } from './review.ts';
import { typingRates } from './stats.ts';

export type LetterState = 'normal' | 'correct' | 'wrong';

export type InputResult =
  | 'letter-correct'
  | 'letter-wrong'
  | 'word-complete'
  | 'word-skipped'
  | 'chapter-complete'
  | 'ignored';

export interface FollowWord {
  word: string;
  label: string;
  clue?: string;
  review?: boolean;
  retry?: boolean;
}

interface Attempt {
  mistake?: WordAnswer['mistake'];
  outcome?: Outcome;
  tested: boolean;
  helped: boolean;
}

export interface WordDraft {
  words: FollowWord[];
  mode: WordMode;
  modes: WordMode[];
  infinite: boolean;
  retryOnly: boolean;
  index: number;
  cursor: number;
  wrongCount: number;
  elapsed: number;
  correct: number;
  total: number;
  completed: number[];
  attempts: [number, Attempt][];
  errors: Record<string, number>;
}

export function isWordDraft(value: unknown): value is WordDraft {
  if (!isObject(value) || !Array.isArray(value.words)) return false;
  const { words, index, cursor } = value;
  const mode = (v: unknown) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(WORD_MODES, v);
  const validIndex = (i: unknown): i is number => typeof i === 'number' && Number.isInteger(i) && i >= 0 && i < words.length;
  const validAttempt = (a: unknown) => isObject(a) && typeof a.tested === 'boolean' && typeof a.helped === 'boolean' &&
    (a.outcome === undefined || ['follow','guided','independent','revealed','wrong','skipped'].includes(String(a.outcome)));
  return mode(value.mode) && Array.isArray(value.modes) && value.modes.every(mode) &&
    typeof value.infinite === 'boolean' && typeof value.retryOnly === 'boolean' &&
    words.every(w => isObject(w) && typeof w.word === 'string' && w.word.length && typeof w.label === 'string' &&
      (w.clue === undefined || typeof w.clue === 'string') &&
      (w.review === undefined || typeof w.review === 'boolean') && (w.retry === undefined || typeof w.retry === 'boolean')) &&
    validIndex(index) && typeof cursor === 'number' && Number.isInteger(cursor) && cursor >= 0 && cursor < words[index].word.length &&
    Array.isArray(value.completed) && value.completed.every(validIndex) &&
    Array.isArray(value.attempts) && value.attempts.every(a => Array.isArray(a) && validIndex(a[0]) && validAttempt(a[1]) &&
      validMistake(a[1].mistake, words[a[0]].word)) &&
    [value.elapsed, value.correct, value.total, value.wrongCount].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) &&
    isObject(value.errors) && Object.values(value.errors).every(Number.isFinite);
}

export const isTestMode = (mode: WordMode) => mode === 'dictation' || mode === 'listen';

export function letterVisible(mode: WordMode, index: number, ch: string) {
  if (mode === 'follow' || !/[a-z]/i.test(ch)) return true;
  return mode === 'initial' ? index === 0 : mode === 'gap' && index % 2 === 0;
}

export interface FollowResult {
  mistakes: Map<string, NonNullable<WordAnswer['mistake']>>;
  stats: FollowStats;
  errorChars: Record<string, number>;
  words: FollowWord[];
  answers: WordAnswer[];
  modes: WordMode[];
  reachedEnd: boolean;
}

export interface FollowStats {
  elapsedSec: number;
  wpm: number;
  accuracy: number;
  correctChars: number;
  totalKeystrokes: number;
  correctKeystrokes: number;
  correctWords: number;
  totalWords: number;
  progress: number;
}

export interface FollowSnapshot {
  /** 当前单词下标 */
  wordIndex: number;
  /** 当前单词文本 */
  word: string;
  /** 当前单词中文提示 */
  label: string;
  /** 单词内已正确输入的字母数（也用于错误字母的渲染位置） */
  cursor: number;
  letterStates: LetterState[];
  /** 当前词处于"输入错误待重打"状态 */
  hasWrong: boolean;
  /** 当前词本轮累计错误次数 */
  wrongCountInWord: number;
  mistake?: { typed: string; expected: string; index: number };
  clue?: string;
  review: boolean;
  retry: boolean;
  helped: boolean;
  started: boolean;
  finished: boolean;
  /** 是否处于暂停中（暂停期间不计时、不接受输入） */
  paused: boolean;
  stats: FollowStats;
}

const MAX_ERRORS_PER_WORD = 4;

/**
 * 单词练习引擎：
 * - 逐字母校验，错后按设置保留或清空前缀
 * - 单词打满自动切下一个，一章打完结束
 * - 同一单词累计错 4 次自动跳过，避免卡死
 */
export class FollowEngine {
  private words: FollowWord[];
  private index = 0;
  private cursor = 0;
  private letterStates: LetterState[] = [];
  private hasWrong = false;
  private wrongCountInWord = 0;
  private completedChars = 0;
  private correctKeystrokes = 0;
  private totalKeystrokes = 0;
  private readonly completedWords = new Set<number>();
  private readonly attempts = new Map<number, Attempt>();
  private readonly modes = new Set<WordMode>();
  private mistake?: FollowSnapshot['mistake'];
  private correction: 'word' | 'letter' = 'word';
  private startTime: number | null = null;
  private endTime: number | null = null;
  private reachedEnd = false;
  private pausedMs = 0;
  private pauseStart: number | null = null;
  private readonly errorChars: Record<string, number> = {};
  constructor(words: FollowWord[], draft?: WordDraft) {
    this.words = [...(draft?.words ?? words)];
    this.resetWordStates();
    if (!draft) return;
    this.index = draft.index;
    this.resetWordStates();
    this.cursor = draft.cursor;
    this.letterStates.fill('correct', 0, this.cursor);
    this.wrongCountInWord = draft.wrongCount;
    this.totalKeystrokes = draft.total;
    this.correctKeystrokes = draft.correct;
    for (const mode of draft.modes) this.modes.add(mode);
    for (const i of draft.completed) {
      this.completedWords.add(i);
      this.completedChars += this.words[i].word.length;
    }
    for (const [i, a] of draft.attempts) this.attempts.set(i, { ...a });
    this.errorChars = { ...draft.errors };
    this.pauseStart = Date.now();
    this.startTime = this.pauseStart - draft.elapsed;
  }

  getDraft(mode: WordMode, infinite: boolean, retryOnly: boolean): WordDraft {
    return {
      mode, infinite, retryOnly, words: [...this.words], modes: [...this.modes], index: this.index,
      cursor: this.hasWrong && this.correction === 'word' ? 0 : this.cursor,
      wrongCount: this.wrongCountInWord, elapsed: this.elapsedMs(Date.now()),
      total: this.totalKeystrokes, correct: this.correctKeystrokes, completed: [...this.completedWords],
      attempts: [...this.attempts].map(([i,a]) => [i,{...a}]), errors: { ...this.errorChars },
    };
  }

  private attempt(mode: WordMode) {
    this.startTime ??= Date.now();
    this.modes.add(mode);
    const a = this.attempts.get(this.index) ?? { tested: isTestMode(mode), helped: false };
    if (!isTestMode(mode)) a.helped = true;
    else if (!a.outcome) a.tested = true;
    this.attempts.set(this.index, a);
    return a;
  }

  reveal(mode: WordMode) {
    if (this.isPaused() || this.isFinished()) return;
    const a = this.attempt(mode);
    if (!a.outcome) a.outcome = 'revealed';
  }

  noteHint() {
    const a = this.attempts.get(this.index) ?? { tested: false, helped: false };
    a.helped = true;
    this.attempts.set(this.index, a);
  }

  private complete(mode: WordMode, a: Attempt) {
    if (a.outcome) return;
    a.outcome = isTestMode(mode) && !a.helped ? 'independent' : mode === 'follow' ? 'follow' : 'guided';
  }

  /** 追补后续单词（无限练习模式使用） */
  appendWords(more: FollowWord[]) {
    for (const w of more) {
      this.words.push(w);
    }
  }

  private currentWord(): FollowWord {
    return this.words[this.index] ?? { word: '', label: '' };
  }

  private resetWordStates() {
    const word = this.currentWord().word;
    this.cursor = 0;
    this.hasWrong = false;
    this.wrongCountInWord = 0;
    this.mistake = undefined;
    this.letterStates = new Array<LetterState>(word.length).fill('normal');
  }

  hasStarted(): boolean {
    return this.startTime !== null;
  }

  isPaused(): boolean {
    return this.pauseStart !== null;
  }

  /** 暂停：停止计时并忽略输入 */
  pause() {
    if (this.startTime === null || this.isFinished() || this.pauseStart !== null) return;
    this.pauseStart = Date.now();
  }

  /** 继续：把暂停时长从总用时中扣除 */
  resume() {
    if (this.pauseStart === null) return;
    this.pausedMs += Date.now() - this.pauseStart;
    this.pauseStart = null;
  }

  /** 有效用时（毫秒），已扣除暂停时长 */
  private elapsedMs(now: number): number {
    if (this.startTime === null) return 0;
    const end = this.endTime ?? now;
    const currentPause = this.pauseStart !== null ? end - this.pauseStart : 0;
    return Math.max(0, end - this.startTime - this.pausedMs - currentPause);
  }

  isFinished(): boolean {
    return this.endTime !== null;
  }

  finish(): boolean {
    if (!this.hasStarted() || this.isFinished()) return false;
    this.endTime = Date.now();
    return true;
  }

  /** 输入单个字符 */
  input(char: string, mode: WordMode = 'follow', correction: 'word' | 'letter' = 'word'): InputResult {
    if (this.isFinished()) return 'ignored';
    if (this.hasWrong) return 'ignored';
    if (this.isPaused()) return 'ignored';
    const word = this.currentWord().word;
    if (word.length === 0) return 'ignored';

    const a = this.attempt(mode);
    this.correction = correction;
    this.totalKeystrokes++;

    const expected = word[this.cursor];
    if (expected !== undefined && matches(char, expected)) {
      this.correctKeystrokes++;
      this.mistake = undefined;
      this.letterStates[this.cursor] = 'correct';
      this.cursor++;
      if (this.cursor >= word.length) {
        if (!this.completedWords.has(this.index)) {
          this.completedWords.add(this.index);
          this.completedChars += word.length;
        }
        this.complete(mode, a);
        this.advanceWord();
        return this.isFinished() ? 'chapter-complete' : 'word-complete';
      }
      return 'letter-correct';
    }

    // 输入错误：标记错误位置，记录错字
    this.hasWrong = true;
    this.wrongCountInWord++;
    a.outcome = 'wrong';
    this.mistake = { typed: char, expected, index: this.cursor };
    if (char.length === 1) a.mistake ??= this.mistake;
    this.errorChars[expected] = (this.errorChars[expected] ?? 0) + 1;
    this.letterStates[this.cursor] = 'wrong';
    if (this.wrongCountInWord >= MAX_ERRORS_PER_WORD) {
      a.outcome = 'skipped';
      this.cursor = 0;
      this.advanceWord();
      return this.isFinished() ? 'chapter-complete' : 'word-skipped';
    }
    return 'letter-wrong';
  }

  clearWrongInput() {
    if (this.isFinished()) return;
    if (this.correction === 'word') this.cursor = 0;
    this.hasWrong = false;
    this.letterStates.fill('normal', this.cursor);
  }

  private advanceWord() {
    const current = this.currentWord();
    const outcome = this.attempts.get(this.index)?.outcome;
    // 留出三个其他词再复现一次。短组直接在结算页提供重练。
    if (!current.retry && outcome && ['wrong','revealed','skipped'].includes(outcome) &&
        this.index + 4 <= this.words.length && !this.words.some(w => w.retry && w.word === current.word)) {
      const at = this.index + 4;
      if (![...this.attempts.keys()].some(i => i >= at)) {
        this.words.splice(at, 0, { ...current, retry: true });
      }
    }
    if (this.index >= this.words.length - 1) {
      this.reachedEnd = true;
      this.finish();
      return;
    }
    this.index++;
    this.resetWordStates();
  }

  /** 手动跳过单词（Ctrl+Shift+方向键） */
  skipWord(direction: 'prev' | 'next', mode: WordMode = 'follow'): boolean {
    if (this.isFinished() || this.isPaused()) return false;
    if (direction === 'prev') {
      if (this.index <= 0) return false;
      this.index--;
      this.resetWordStates();
    } else {
      const a = this.attempt(mode);
      if (!this.completedWords.has(this.index) && !a.outcome) a.outcome = 'skipped';
      this.cursor = 0;
      this.advanceWord();
    }
    return true;
  }

  getResult(): FollowResult {
    const answers: WordAnswer[] = [];
    const mistakes: FollowResult['mistakes'] = new Map();
    this.words.forEach((word, index) => {
      const attempt = this.attempts.get(index);
      if (!attempt?.outcome) return;
      const { outcome, tested } = attempt;
      if (attempt.mistake && !mistakes.has(word.word)) mistakes.set(word.word, attempt.mistake);
      answers.push({
        target: word.word, label: word.label, correct: ['follow', 'guided', 'independent'].includes(outcome),
        outcome, tested, review: !!word.review, clue: word.clue,
      });
    });
    return {
      stats: this.getStats(), errorChars: { ...this.errorChars }, modes: [...this.modes],
      words: [...this.words], answers: gradeOnce(answers), reachedEnd: this.reachedEnd, mistakes,
    };
  }

  getStats(now: number = Date.now()): FollowStats {
    const elapsedSec = this.elapsedMs(now) / 1000;
    const correctChars = this.completedChars + (this.completedWords.has(this.index) ? 0 : this.cursor);
    return {
      elapsedSec,
      ...typingRates(elapsedSec, correctChars, this.totalKeystrokes, this.correctKeystrokes),
      correctChars,
      totalKeystrokes: this.totalKeystrokes,
      correctKeystrokes: this.correctKeystrokes,
      correctWords: this.completedWords.size,
      totalWords: this.words.length,
      progress:
        this.words.length === 0
          ? 0
          : this.reachedEnd
            ? 100
            : Math.round((this.index / this.words.length) * 100),
    };
  }

  getSnapshot(now: number = Date.now()): FollowSnapshot {
    const current = this.currentWord();
    return {
      wordIndex: this.index,
      word: current.word,
      label: current.label,
      cursor: this.cursor,
      letterStates: [...this.letterStates],
      hasWrong: this.hasWrong,
      wrongCountInWord: this.wrongCountInWord,
      mistake: this.mistake,
      clue: current.clue,
      review: !!current.review,
      retry: !!current.retry,
      helped: !!this.attempts.get(this.index)?.helped,
      started: this.hasStarted(),
      finished: this.isFinished(),
      paused: this.isPaused(),
      stats: this.getStats(now),
    };
  }
}

import type { FollowStats } from './followEngine.ts';
import { typingRates } from './stats.ts';
import { matches } from './characters.ts';
import { isObject } from '../storage/schema.ts';

export interface ArticleDraft {
  index: number;
  cursor: number;
  elapsed: number;
  correct: number;
  total: number;
  errors: Record<string, number>;
  text: string;
}

export function isArticleDraft(d: unknown): d is ArticleDraft {
  return isObject(d) && typeof d.text === 'string' &&
    [d.index, d.cursor, d.elapsed, d.correct, d.total].every(n => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0) &&
    isObject(d.errors) && Object.values(d.errors).every(Number.isFinite);
}

export type ArticleCharState = 'pending' | 'correct' | 'wrong';

export type ArticleInputResult =
  | 'correct'
  | 'wrong'
  | 'paragraph-complete'
  | 'article-complete'
  | 'ignored';

export interface ArticleSnapshot {
  /** 当前段落下标 */
  paragraphIndex: number;
  /** 当前段落英文原文 */
  paragraphText: string;
  /** 段内已输入的字符位置 */
  cursor: number;
  states: ArticleCharState[];
  started: boolean;
  finished: boolean;
  /** 是否暂停中（暂停不计时、不接受输入） */
  paused: boolean;
  /** 累计错误字符（错字热力） */
  errorChars: Record<string, number>;
  stats: FollowStats;
}

/**
 * 文章跟打引擎：
 * - 以段落为单位推进，段内逐字符校验
 * - 输入错误时停在原地（必须输对才能继续），错误计入统计
 * - 支持退格回退已输入的字符
 * - 大小写不敏感（便于专注拼写与节奏）
 */
export class ArticleEngine {
  private readonly paragraphs: string[];
  private readonly totalChars: number;
  private charactersBeforeParagraph = 0;
  private index = 0;
  private cursor = 0;
  private states: ArticleCharState[] = [];
  private startTime: number | null = null;
  private endTime: number | null = null;
  private correctKeystrokes = 0;
  private totalKeystrokes = 0;
  private completedParagraphs = 0;
  private pausedMs = 0;
  private pauseStart: number | null = null;
  private readonly errorChars: Record<string, number> = {};

  constructor(paragraphs: string[], draft?: ArticleDraft) {
    this.paragraphs = paragraphs;
    this.totalChars = paragraphs.reduce((length, paragraph) => length + paragraph.length, 0);
    this.resetParagraph();
    if (!draft || paragraphs[draft.index] !== draft.text || draft.cursor >= draft.text.length) return;
    this.index = this.completedParagraphs = draft.index;
    this.charactersBeforeParagraph = paragraphs.slice(0, this.index).reduce((n,p) => n + p.length, 0);
    this.resetParagraph();
    this.cursor = draft.cursor;
    this.states.fill('correct', 0, this.cursor);
    this.pauseStart = Date.now();
    this.startTime = this.pauseStart - draft.elapsed;
    this.totalKeystrokes = draft.total;
    this.correctKeystrokes = draft.correct;
    this.errorChars = { ...draft.errors };
  }

  getDraft(): ArticleDraft {
    return {
      index: this.index, cursor: this.cursor, elapsed: Math.round(this.elapsedSec(Date.now()) * 1000),
      total: this.totalKeystrokes, correct: this.correctKeystrokes, errors: { ...this.errorChars }, text: this.currentText(),
    };
  }

  private currentText(): string {
    return this.paragraphs[this.index] ?? '';
  }

  private resetParagraph() {
    this.cursor = 0;
    this.states = new Array<ArticleCharState>(this.currentText().length).fill('pending');
  }

  hasStarted(): boolean {
    return this.startTime !== null;
  }

  isFinished(): boolean {
    return this.endTime !== null;
  }

  finish(): boolean {
    if (!this.hasStarted() || this.isFinished()) return false;
    this.endTime = Date.now();
    return true;
  }

  isPaused(): boolean {
    return this.pauseStart !== null;
  }

  /** 暂停：停止计时并忽略输入 */
  pause() {
    if (this.startTime === null || this.isFinished() || this.pauseStart !== null) return;
    this.pauseStart = Date.now();
  }

  resume() {
    if (this.pauseStart === null) return;
    this.pausedMs += Date.now() - this.pauseStart;
    this.pauseStart = null;
  }

  input(char: string): ArticleInputResult {
    if (this.isFinished() || this.isPaused()) return 'ignored';
    const text = this.currentText();
    if (text.length === 0) return 'ignored';

    if (this.startTime === null) this.startTime = Date.now();
    this.totalKeystrokes++;
    const expected = text[this.cursor];

    if (matches(char, expected)) {
      this.states[this.cursor] = 'correct';
      this.correctKeystrokes++;
      this.cursor++;

      if (this.cursor >= text.length) {
        this.completedParagraphs++;
        if (this.index >= this.paragraphs.length - 1) {
          this.finish();
          return 'article-complete';
        }
        this.charactersBeforeParagraph += text.length;
        this.index++;
        this.resetParagraph();
        return 'paragraph-complete';
      }
      return 'correct';
    }

    // 输错：标记红色并停在原地
    this.states[this.cursor] = 'wrong';
    this.errorChars[expected] = (this.errorChars[expected] ?? 0) + 1;
    return 'wrong';
  }

  backspace() {
    if (this.isFinished() || this.isPaused() || this.cursor <= 0) return;
    // 同时清除"待输入字符"上的错误标记，避免退格后红字残留
    this.states[this.cursor] = 'pending';
    this.cursor--;
    this.states[this.cursor] = 'pending';
  }

  /** 有效用时（秒），已扣除暂停时长 */
  private elapsedSec(now: number): number {
    if (this.startTime === null) return 0;
    const end = this.endTime ?? now;
    const currentPause = this.pauseStart !== null ? end - this.pauseStart : 0;
    return Math.max(0, (end - this.startTime - this.pausedMs - currentPause) / 1000);
  }

  getSnapshot(now: number = Date.now()): ArticleSnapshot {
    const elapsed = this.elapsedSec(now);
    const doneChars = this.charactersBeforeParagraph + this.cursor;

    const stats: FollowStats = {
      elapsedSec: elapsed,
      ...typingRates(elapsed, doneChars, this.totalKeystrokes, this.correctKeystrokes),
      correctChars: doneChars,
      totalKeystrokes: this.totalKeystrokes,
      correctKeystrokes: this.correctKeystrokes,
      correctWords: this.completedParagraphs,
      totalWords: this.paragraphs.length,
      progress: this.totalChars === 0 ? 0 : Math.floor(doneChars / this.totalChars * 100),
    };

    return {
      paragraphIndex: this.index,
      paragraphText: this.currentText(),
      cursor: this.cursor,
      states: [...this.states],
      started: this.hasStarted(),
      finished: this.isFinished(),
      paused: this.isPaused(),
      errorChars: { ...this.errorChars },
      stats,
    };
  }
}

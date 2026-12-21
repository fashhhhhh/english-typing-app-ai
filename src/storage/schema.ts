import { WORD_MODES, type AppSettings, type CustomArticle, type CustomCorpus, type PracticeMode, type PracticeRecord, type WordProgress, type WrongItem } from './types.ts';

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

function isNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isMode(value: unknown): value is PracticeMode {
  return value === 'word' || value === 'sentence' || value === 'article';
}

export function isPracticeRecord(value: unknown): value is PracticeRecord {
  return isObject(value) && isText(value.id) && isMode(value.mode) &&
    isText(value.sourceName) && isText(value.level) && isNonNegative(value.createdAt) &&
    isNonNegative(value.wpm) && isNonNegative(value.accuracy) && value.accuracy <= 100 &&
    isNonNegative(value.durationSec) && isObject(value.errorChars) &&
    Object.values(value.errorChars).every(isNonNegative) &&
    (value.progress === undefined || (isNonNegative(value.progress) && value.progress <= 100)) &&
    (value.wordStats === undefined || isWordStats(value.wordStats));
}

function isWordStats(value: unknown) {
  if (!isObject(value)) return false;
  const { total, tested, independent, reviewed, recalled } = value;
  return [total, tested, independent, reviewed, recalled].every(Number.isSafeInteger) &&
    isNonNegative(total) && isNonNegative(tested) && isNonNegative(independent) &&
    isNonNegative(reviewed) && isNonNegative(recalled) && independent <= tested &&
    tested <= total && recalled <= reviewed && reviewed <= tested && recalled <= independent;
}

export function isProgress(value: unknown): value is WordProgress {
  return isObject(value) && isText(value.target) && !!value.target.trim() &&
    isNonNegative(value.stage) && Number.isInteger(value.stage) && value.stage <= 3 &&
    isNonNegative(value.updatedAt) && (value.due === undefined || isNonNegative(value.due));
}

export function validMistake(v: unknown, target: string) {
  return v === undefined || (isObject(v) && isNonNegative(v.index) && Number.isInteger(v.index) &&
    v.index < target.length && v.expected === target[v.index] && isText(v.typed) && v.typed.length === 1);
}

export function isWrongItem(value: unknown): value is WrongItem {
  return isObject(value) && isText(value.id) && isMode(value.type) &&
    isText(value.target) && value.target.trim().length > 0 && isText(value.label) &&
    validMistake(value.mistake, value.target) && (value.lastOutcome === undefined ||
      value.lastOutcome === 'wrong' || value.lastOutcome === 'skipped' || value.lastOutcome === 'revealed') &&
    isNonNegative(value.wrongCount) && Number.isInteger(value.wrongCount) && value.wrongCount > 0 &&
    isNonNegative(value.lastWrongAt) && isNonNegative(value.nextReviewAt);
}

export function isCorpus(value: unknown): value is CustomCorpus {
  return isObject(value) && isText(value.id) && isText(value.name) && isMode(value.type) &&
    isNonNegative(value.createdAt) && Array.isArray(value.items) && value.items.every(isText);
}

export function isArticle(value: unknown): value is CustomArticle {
  return isObject(value) && isText(value.id) && isText(value.title) && isText(value.titleEn) &&
    isText(value.author) && isText(value.level) && isText(value.intro) &&
    isNonNegative(value.createdAt) && Array.isArray(value.paragraphs) && value.paragraphs.length > 0 &&
    value.paragraphs.every((paragraph: unknown) => (
      isObject(paragraph) && isText(paragraph.en) && paragraph.en.trim().length > 0 && isText(paragraph.zh)
    ));
}

const settingsChecks = {
  sound: (value: unknown) => typeof value === 'boolean',
  autoSpeak: (value: unknown) => typeof value === 'boolean',
  chapterSize: (value: unknown) => isNonNegative(value) && Number.isInteger(value) && value >= 1 && value <= 100,
  infinite: (value: unknown) => typeof value === 'boolean',
  theme: (value: unknown) => value === 'light' || value === 'dark' || value === 'system',
  defaultLevel: (value: unknown) => isText(value) && value.length > 0,
  defaultMode: (value: unknown) => isText(value) && Object.prototype.hasOwnProperty.call(WORD_MODES, value),
  phonetics: (value: unknown) => value === 'off' || value === 'us' || value === 'uk' || value === 'both',
  correction: (value: unknown) => value === 'word' || value === 'letter',
  immersive: (value: unknown) => typeof value === 'boolean',
  articleShowZh: (value: unknown) => typeof value === 'boolean',
} satisfies Record<keyof AppSettings, (value: unknown) => boolean>;

export function isSettings(value: unknown): value is Record<string, unknown> {
  return isObject(value) && Object.entries(settingsChecks).every(([key, check]) => (
    !Object.prototype.hasOwnProperty.call(value, key) || check(value[key])
  ));
}

/** 只保留认识且有效的设置项，旧存档里缺失的字段由默认值补齐。 */
export function cleanSettings(value: unknown): Partial<AppSettings> {
  if (!isObject(value)) return {};
  return Object.fromEntries(Object.entries(settingsChecks)
    .filter(([key, check]) => check(value[key]))
    .map(([key]) => [key, value[key]]));
}

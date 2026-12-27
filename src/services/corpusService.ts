import type { PracticeMode, StorageProvider, WordProgress, WrongItem } from '../storage/types.ts';
import wordLibraries from '../data/word-libraries.json' with { type: 'json' };

type WordEntry = [word: string, meaning: string];

export interface LevelMeta {
  id: string;
  name: string;
}

export const WORD_LEVELS: LevelMeta[] = wordLibraries;

/** 词库体积较大（每级数百 KB），按级别懒加载并缓存 */
const wordLoaders = new Map<string, () => Promise<{ default: string[][] }>>([
  ['gaokao', () => import('../data/gaokao-words.json', { with: { type: 'json' } })],
  ['cet4', () => import('../data/cet4-words.json', { with: { type: 'json' } })],
  ['cet6', () => import('../data/cet6-words.json', { with: { type: 'json' } })],
  ['kaoyan', () => import('../data/kaoyan-words.json', { with: { type: 'json' } })],
  ['toefl', () => import('../data/toefl-words.json', { with: { type: 'json' } })],
]);
const wordCache = new Map<string, Promise<WordEntry[]>>();

async function loadBuiltinWords(level: string): Promise<WordEntry[]> {
  const cached = wordCache.get(level);
  if (cached) return cached;
  const load = wordLoaders.get(level);
  if (!load) return [];
  const request = load().then(({ default: entries }) => entries as WordEntry[]).catch((error: unknown) => {
    wordCache.delete(level);
    throw error;
  });
  wordCache.set(level, request);
  return request;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * 解析词条行，兼容三种常见格式：
 * - "abandon|v. 放弃"
 * - "abandon\tv. 放弃"（下载的词表常见）
 * - "abandon v. 放弃"（以中文为分界）
 */
export function parseEntryLine(line: string): { word: string; meaning: string } {
  const trimmed = line.replace(/^\uFEFF/, '').trim();
  let idx = trimmed.indexOf('|');
  if (idx === -1) idx = trimmed.indexOf('\t');
  if (idx > 0) {
    return {
      word: trimmed.slice(0, idx).trim(),
      meaning: trimmed.slice(idx + 1).trim().replace(/\s+/g, ' '),
    };
  }

  const nonAscii = trimmed.search(/[^\x00-\x7F]/);
  if (nonAscii > 0) {
    const head = trimmed.slice(0, nonAscii).trim();
    const parts = head.split(/\s+/);
    const word = parts[0];
    const posTag = parts.slice(1).join(' ');
    const meaning = trimmed.slice(head.length).trim().replace(/\s+/g, ' ');
    return { word, meaning: posTag ? `${posTag} ${meaning}` : meaning };
  }

  return { word: trimmed, meaning: '' };
}

export function getWordLevels(storage: StorageProvider): LevelMeta[] {
  return [...WORD_LEVELS, ...storage.getCustomCorpora().filter(c => c.type === 'word')
    .map(c => ({ id: 'custom-' + c.id, name: c.name }))];
}

/** 同一词库忽略大小写去重，自定义词库不会混入内置题目。 */
export function customWords(lines: string[]): WordEntry[] {
  const entries = new Map<string, WordEntry>();
  for (const line of lines) {
    const { word, meaning } = parseEntryLine(line);
    const key = word.toLowerCase();
    if (!/^[a-z]/i.test(word) || !/^[ -~]+$/.test(word) || entries.has(key)) continue;
    entries.set(key, [word, meaning || '暂无释义']);
  }
  return [...entries.values()];
}

export async function getWordsByLevel(level: string, storage: StorageProvider): Promise<WordEntry[]> {
  if (!level.startsWith('custom')) return loadBuiltinWords(level);
  const lines = storage.getCustomCorpora()
    .filter(c => c.type === 'word' && (level === 'custom' || 'custom-' + c.id === level))
    .flatMap(c => c.items);
  return customWords(lines);
}

export interface Question {
  target: string;
  label: string;
  review: boolean;
  clue?: string;
}

export interface Coverage {
  total: number;
  seen: number;
  learning: number;
  mastered: number;
  due: number;
}

export function coverage(pool: WordEntry[], progress: WordProgress[], now = Date.now()): Coverage {
  const known = new Map(progress.map(p => [p.target.toLowerCase(), p]));
  const summary = { total: pool.length, seen: 0, learning: 0, mastered: 0, due: 0 };
  for (const [word] of pool) {
    const item = known.get(word.toLowerCase());
    if (!item) continue;
    summary.seen++;
    if (item.stage === 3) summary.mastered++;
    else if (item.due !== undefined) {
      summary.learning++;
      if (item.due <= now) summary.due++;
    }
  }
  return summary;
}

export async function libraryCoverage(level: string, storage: StorageProvider, progress = storage.getProgress()) {
  return coverage(await getWordsByLevel(level, storage), progress);
}

// 四级中同长度、同释义的词优先使用语义或拼写习惯提示。
const hints = new Map(Object.entries({
  inquire: '询问 · 常用美式拼写', enquire: '询问 · 常用英式拼写',
  inquiry: '询问 · 常用美式拼写', enquiry: '询问 · 常用英式拼写',
  lessen: '使程度减轻', reduce: '使数量降低',
  context: '上下文、语境', setting: '故事发生的场景',
  handle: '经手、应付', tackle: '着手解决难题',
  emphasize: '着重指出', underline: '也可指在文字下画线',
  effect: '侧重产生的结果', impact: '也可指冲击、撞击',
  farther: '更远的物理距离', further: '也可表示进一步的',
  grey: '英式拼写', gray: '美式拼写',
  anyhow: '以 how 结尾', anyway: '以 way 结尾',
  sunshine: '也可比喻快乐、温暖', sunlight: '太阳发出的光线',
}));

/** 相邻字符串的公共前缀即可确定最短区别提示，避免大词表逐对扫描。 */
export function clueMap(pool: WordEntry[]) {
  const groups = new Map<string, string[]>();
  const clues = new Map<string, string>();
  for (const [word, label] of pool) {
    const id = label + '|' + word.length;
    const group = groups.get(id);
    if (group) group.push(word.toLowerCase());
    else groups.set(id, [word.toLowerCase()]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const words = Array.from(new Set(group)).sort();
    if (words.length < 2) continue;
    words.forEach((word, i) => {
      let idx = 0;
      for (const other of [words[i-1], words[i+1]]) {
        if (!other) continue;
        let common = 0;
        while (common < word.length && other[common] === word[common]) common++;
        idx = Math.max(idx, common);
      }
      const prefix = idx === word.length - 1 ? '末字母 ' + word[idx] : word.slice(0,idx+1) + '…';
      clues.set(word, hints.get(word) ?? prefix);
    });
  }
  return clues;
}

export function maskMeaning(label: string, target: string) {
  return label.replace(/[a-zA-Z'-]+/g, s => s.toLowerCase() === target.toLowerCase() ? '…' : s);
}

/** 取已到期的错词复习项（按到期时间升序） */
export function getDueWrongItems(storage: StorageProvider, mode: PracticeMode): WrongItem[] {
  const now = Date.now();
  return storage
    .getWrongBook()
    .filter((w) => w.type === mode && w.nextReviewAt <= now)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
}

// Built-in pools are reused between rounds. Custom imports get a fresh array.
const queueClues = new WeakMap<WordEntry[], Map<string, string>>();

/** 到期复习优先，其次为未接触的新词。无限模式先走完一轮再重复。 */
export async function buildMixedQueue(
  mode: PracticeMode,
  level: string,
  storage: StorageProvider,
  count: number,
  exclude: ReadonlySet<string> = new Set(),
): Promise<Question[]> {
  const pool = await getWordsByLevel(level, storage);
  const progress = new Map(storage.getProgress().map(p => [p.target.toLowerCase(), p]));
  const due = new Map(getDueWrongItems(storage, mode).map(w => [w.target.toLowerCase(), w.nextReviewAt]));
  let clues = queueClues.get(pool);
  if (!clues) {
    clues = clueMap(pool);
    queueClues.set(pool, clues);
  }
  const ready: WordEntry[] = [], fresh: WordEntry[] = [], familiar: WordEntry[] = [], later: WordEntry[] = [];
  const now = Date.now();
  for (const entry of pool) {
    const key = entry[0].toLowerCase();
    if (exclude.has(key)) continue;
    const item = progress.get(key);
    const reviewAt = due.get(key) ?? item?.due;
    if (reviewAt !== undefined && reviewAt <= now) {
      due.set(key, reviewAt);
      ready.push(entry);
    } else if (!item) fresh.push(entry);
    else if (item.stage === 0 && item.due === undefined) familiar.push(entry);
    else later.push(entry);
  }
  ready.sort(([a], [b]) => due.get(a.toLowerCase())! - due.get(b.toLowerCase())!);
  const limit = Math.ceil(count / 2);
  const selected = ready.slice(0, limit);
  // Sample without replacement. Only shuffle as many entries as this round needs.
  function fill(group: WordEntry[]) {
    while (selected.length < count && group.length) {
      const i = Math.floor(Math.random() * group.length);
      selected.push(group[i]);
      group[i] = group[group.length - 1];
      group.pop();
    }
  }
  fill(fresh);
  selected.push(...ready.slice(limit, limit + count - selected.length));
  fill(familiar);
  fill(later);
  return shuffle(selected).map(([target, label]) => {
    const key = target.toLowerCase();
    return { target, label, review: due.has(key), clue: clues.get(key) };
  });
}

export function levelName(levelId: string): string {
  return WORD_LEVELS.find((l) => l.id === levelId)?.name ?? levelId;
}

/** 供词库页浏览：返回内置与自定义语料的概览 */
export interface CorpusOverview {
  /** 内置语料为 builtin- 前缀，自定义语料为其真实 id（供删除使用） */
  id: string;
  mode: PracticeMode;
  levelId: string;
  name: string;
  count: number;
  sample: string[];
  custom: boolean;
}

export function getCorpusOverviews(storage: StorageProvider): CorpusOverview[] {
  const overviews: CorpusOverview[] = wordLibraries.map((meta) => ({
      id: `builtin-word-${meta.id}`,
      mode: 'word',
      levelId: meta.id,
      name: meta.name,
      count: meta.count,
      sample: meta.sample,
      custom: false,
  }));
  for (const c of storage.getCustomCorpora().filter(c => c.type === 'word')) {
    const rows = customWords(c.items);
    overviews.push({
      id: c.id,
      mode: c.type,
      levelId: 'custom-' + c.id,
      name: c.name,
      count: rows.length,
      sample: rows.slice(0, 6).map(([word]) => word),
      custom: true,
    });
  }
  return overviews;
}

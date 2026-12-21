import { isObject } from '../storage/schema.ts';
import {
  cardIssue,
  int,
  normalize,
  positions,
  validId,
  validOptions,
  validTarget,
  validText,
  type Card,
} from './cards.ts';
import type { CustomArticle } from '../storage/types.ts';

export const levels = { basic: '初级', cet4: '四级', cet6: '六级' };
export type Level = keyof typeof levels;
export interface Target {
  id: string;
  target: string;
  meaning?: string;
  sense?: string;
  focus?: number;
}
export interface Line extends Target {
  sentence: string;
  options?: string[];
}
export type RequestData =
  | { kind: 'context'; items: Line[]; level: Level; promptVersion: 'A' | 'B' }
  | { kind: 'practice'; items: Target[]; level: Level; topic: string; length: number; sentencesOnly?: boolean };
export interface Meta {
  requestId: string;
  model: string;
  version: string;
  ms: number;
  tokens: number | null;
}
export type Generated = { cards: Card[]; article?: CustomArticle; issues: string[] };
export type Anchor = { articleId: string; paragraph: number; sentence: string; offset: number };

export function isRequest(v: unknown): v is RequestData {
  if (
    !isObject(v) ||
    typeof v.level !== 'string' ||
    !Object.prototype.hasOwnProperty.call(levels, v.level) ||
    !Array.isArray(v.items) ||
    !v.items.length ||
    v.items.length > 5
  )
    return false;
  const keys = new Set<string>();
  if (v.kind === 'practice') {
    if (v.sentencesOnly !== undefined && typeof v.sentencesOnly !== 'boolean') return false;
    if (!validText(v.topic, 80) || !int(v.length) || v.length < 40 || v.length > 200) return false;
  } else if (v.kind !== 'context' || (v.promptVersion !== 'A' && v.promptVersion !== 'B')) return false;
  return v.items.every((i) => {
    if (!isObject(i) || !validId(i.id) || keys.has(i.id) || !validTarget(i.target)) return false;
    keys.add(i.id);
    if (i.focus !== undefined && (!int(i.focus) || i.focus >= i.target.length)) return false;
    if (i.meaning !== undefined && !validText(i.meaning, 100)) return false;
    if (i.sense !== undefined && !validText(i.sense, 100)) return false;
    return (
      v.kind === 'practice' ||
      (validText(i.sentence) &&
        positions(i.sentence, i.target).length > 0 &&
        (i.options === undefined || validOptions(i.options)))
    );
  });
}

export function locate(
  article: Pick<CustomArticle, 'paragraphs' | 'id'>,
  target: string,
  sentence?: string,
): Anchor | undefined {
  for (const [i, p] of article.paragraphs.entries()) {
    if (sentence && !p.en.includes(sentence)) continue;
    const text = sentence || p.en;
    const offset = positions(text, target)[0];
    if (offset !== undefined) return { articleId: article.id, paragraph: i + 1, sentence: text, offset };
  }
}

function readArticle(raw: Record<string, unknown>, group: string, level: Level): CustomArticle | undefined {
  if (
    !validText(raw.title, 120) ||
    !Array.isArray(raw.paragraphs) ||
    raw.paragraphs.length < 1 ||
    raw.paragraphs.length > 20 ||
    !raw.paragraphs.every((p) => isObject(p) && validText(p.en) && validText(p.zh))
  )
    return;
  return {
    id: 'story-' + group,
    title: raw.title,
    titleEn: '',
    author: '模型生成',
    intro: '主题短文 · ' + levels[level],
    level: level === 'cet6' ? 'advanced' : level === 'cet4' ? 'intermediate' : 'basic',
    createdAt: Date.now(),
    paragraphs: raw.paragraphs.map(({ en, zh }) => ({ en, zh })),
  };
}

/** Map by the requested IDs only. Nothing from the provider may choose a local ID or mutate an article. */
export function decode(raw: unknown, request: RequestData, group: string, anchors: Map<string, Anchor>): Generated {
  const cards: Card[] = [],
    issues: string[] = [];
  if (!isObject(raw) || !Array.isArray(raw.items)) return { cards, issues: ['返回格式错误'] };
  const article = request.kind === 'practice' ? readArticle(raw, group, request.level) : undefined;
  if (request.kind === 'practice' && !article) return { cards, issues: ['文章缺少标题或中英段落'] };
  const items = raw.items.filter(isObject);
  if (items.some((r) => !request.items.some((i) => i.id === r.id))) issues.push('已拒绝未知编号');
  for (const input of request.items) {
    const { target, id } = input;
    const found = items.filter((i) => i.id === id);
    const reject = (why: string) => issues.push(target + ' · ' + why);
    if (found.length !== 1) {
      reject(found.length ? '重复编号' : '缺少结果');
      continue;
    }
    const r = found[0];
    if (r.status === 'skip') {
      reject(validText(r.reason, 200) && r.answer == null ? '跳过，' + r.reason : '无效跳过');
      continue;
    }
    const anchor = article ? validText(r.sentence) && locate(article, target, r.sentence) : anchors.get(id);
    const line = request.kind === 'context' ? (input as Line) : undefined;
    if (!anchor || (line && anchor.sentence !== line.sentence)) {
      reject('无法定位原句');
      continue;
    }
    if (
      r.status !== 'ok' ||
      !int(r.answer) ||
      !validText(r.why) ||
      !validText(r.evidence) ||
      !validText(r.gap) ||
      !validText(r.hintZh) ||
      r.ambiguous === true ||
      /无法(确认|确定|判断)|均不符合|多解|有歧义|上下文不足/.test(r.why) ||
      (line?.options && r.options !== undefined && JSON.stringify(line.options) !== JSON.stringify(r.options)) ||
      !validOptions(line?.options ?? r.options)
    ) {
      reject('答案不确定或结构不完整');
      continue;
    }
    const options = (line?.options ?? r.options) as string[];
    if (input.sense && options[r.answer] !== input.sense) {
      reject('与指定复习义项不符');
      continue;
    }
    const reviews =
      Array.isArray(r.reviews) && r.reviews.length <= 6 && r.reviews.every((x) => validText(x))
        ? (r.reviews as string[])
        : [];
    const key = group + '-' + id;
    const c: Card = {
      ...anchor,
      id: key,
      group,
      target,
      senseKey: 'model:' + key,
      source: 'model',
      options,
      answer: r.answer,
      evidence: r.evidence,
      why: r.why,
      gap: r.gap,
      hintZh: r.hintZh,
      reviews,
    };
    const issue = cardIssue(c);
    if (issue || !positions(anchor.sentence, normalize(target)).includes(anchor.offset))
      reject(issue || '目标词错位');
    else cards.push(c);
  }
  return { cards, article, issues };
}

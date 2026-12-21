import builtin from './builtin.json' with { type: 'json' };
import { typingChar } from '../engine/characters.ts';
import { isObject } from '../storage/schema.ts';

export const sources = { builtin: '内置示例', manual: '手动编写', local: '本地规则', model: '模型生成' };
export type Source = keyof typeof sources;
export interface Card {
  id: string;
  articleId: string;
  paragraph: number;
  sentence: string;
  offset: number;
  contextBefore?: string;
  target: string;
  senseKey: string;
  options: string[];
  answer: number;
  evidence: string;
  why: string;
  gap: string;
  hintZh: string;
  reviews: string[];
  source: Source;
  group?: string;
}

export const normalize = (s: string) => Array.from(s.trim(), typingChar).join('');
export const fingerprint = (s: string) => normalize(s).replace(/[^a-z0-9]/g, '');
export const validText = (v: unknown, limit = 1200): v is string =>
  typeof v === 'string' && !!v.trim() && v.length <= limit;
export const validId = (v: unknown): v is string => validText(v, 160) && /^[\w:-]+$/.test(v);
export const int = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
export const validTarget = (s: unknown): s is string =>
  validText(s, 64) && /^[a-z]+(?:['’‐‑–— -][a-z]+){0,6}$/i.test(s);

export function positions(sentence: string, target: string) {
  if (!validTarget(target)) return [];
  const pattern = new RegExp('(?<![a-z0-9_-])' + normalize(target) + '(?![a-z0-9_-])', 'gi');
  return [...sentence.replace(/[‘’‚‛ʼ＇−‐‑‒–—―]/g, typingChar).matchAll(pattern)].map((m) => m.index!);
}

export function tokens(sentence: string) {
  return [...sentence.matchAll(/[a-z]+(?:['’‐‑–—-][a-z]+)*/gi)].map((m) => ({ target: m[0], offset: m.index! }));
}

export function sentences(en: string) {
  return en
    .split(/(?<=[.!?])\s+|(?<=[.!?]["”’])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function validGap(gap: unknown, target: string, sentence: string) {
  return (
    validText(gap) &&
    gap.split('___').length === 2 &&
    !gap.replace('___', '').includes('_') &&
    /[a-z]/i.test(gap) &&
    !/[a-z]___|___[a-z]/i.test(gap) &&
    !positions(gap, target).length &&
    fingerprint(gap.replace('___', target)) !== fingerprint(sentence)
  );
}

export function validOptions(options: unknown): options is string[] {
  return (
    Array.isArray(options) &&
    options.length === 3 &&
    options.every((o) => validText(o, 100) && /\p{Script=Han}/u.test(o)) &&
    new Set(options.map((o) => normalize(o).replace(/\s/g, ''))).size === 3
  );
}

export function cardIssue(c: Card): string {
  if (!validTarget(c.target) || !validText(c.sentence) || !positions(c.sentence, c.target).includes(c.offset))
    return '请核对原句和目标词位置';
  if (!validOptions(c.options) || ![0, 1, 2].includes(c.answer)) return '请填三个不同的中文释义';
  if (!validText(c.evidence) || !c.sentence.includes(c.evidence)) return '证据须是原句中的连续片段';
  if (!validText(c.why)) return '请填写判断依据';
  if (
    c.gap &&
    (!validGap(c.gap, c.target, c.sentence) ||
      !validText(c.hintZh) ||
      !/\p{Script=Han}/u.test(c.hintZh) ||
      positions(c.hintZh, c.target).length)
  )
    return '请换一个句子，只留一个 ___ 和中文提示，避免泄露原词';
  if (
    c.reviews.some((s) => !validGap(s, c.target, c.sentence)) ||
    new Set([c.gap, ...c.reviews].map(fingerprint)).size !== c.reviews.length + 1
  )
    return '复测须使用不同的新句，每句只留一个 ___';
  return '';
}

export function isCard(c: unknown): c is Card {
  return (
    isObject(c) &&
    validId(c.id) &&
    validId(c.articleId) &&
    int(c.paragraph) &&
    c.paragraph > 0 &&
    validId(c.senseKey) &&
    (c.group === undefined || validId(c.group)) &&
    (c.contextBefore === undefined || validText(c.contextBefore)) &&
    typeof c.source === 'string' &&
    Object.hasOwnProperty.call(sources, c.source) &&
    int(c.offset) &&
    typeof c.gap === 'string' &&
    typeof c.hintZh === 'string' &&
    c.hintZh.length <= 1200 &&
    Array.isArray(c.reviews) &&
    c.reviews.length <= 12 &&
    !cardIssue(c as unknown as Card)
  );
}

// Extra unseen sentences allow both skills to progress without reusing the same test.
const extra = [
  [
    'The camper lit a ___ and held it to the paper.',
    'Strike a ___ against the side of the box.',
    'A single ___ was enough to start the fire.',
    'Blow out the ___ before you drop it.',
    'He burned his finger on a ___ while lighting the stove.',
  ],
  [
    'The only ___ came from a small candle.',
    'Bright ___ poured through the glass roof.',
    'Plants need ___ to grow.',
    'She read by the ___ of the moon.',
    'The curtains kept out most of the morning ___.',
  ],
  [
    'Can you ___ the stove for me?',
    'Use this candle to ___ the others.',
    'It took several tries to ___ the wet wood.',
    'We had no matches to ___ the gas burner.',
    'They used dry leaves to ___ a fire.',
  ],
  [
    'A ___ layer of dust covered his desk.',
    'She drew a ___ line with a sharp pencil.',
    'The beach was covered with ___ white sand.',
    'A ___ spray of water cooled her face.',
    'Use a ___ needle to sew the silk.',
  ],
  [
    'Please ___ the key to the driver.',
    'Could you ___ me a towel?',
    'I will ___ the letter to her myself.',
    'Please ___ your ticket to the guard.',
    'Can you ___ me that pen?',
  ],
  [
    'My left ___ hurts when I move my fingers.',
    'He wore a glove on his right ___.',
    'She held my ___ as we crossed the road.',
    'Raise your ___ if you know the answer.',
    'A ring shone on her left ___.',
  ],
  [
    'There is a bakery on the next ___.',
    'Our hotel is one ___ east of the park.',
    'She walked around the ___ after dinner.',
    'The museum takes up an entire city ___.',
    'The bus stop is half a ___ away.',
  ],
  [
    'The guard held a heavy ___ in his fist.',
    'The officer carried a short ___ for protection.',
    'He struck the gate with a wooden ___.',
    'The guard dropped his ___ and drew a whistle.',
    'The policeman hung the ___ from his belt.',
  ],
  [
    'It was ___ of her to share her lunch.',
    'Our neighbors were ___ enough to help us move.',
    'Be ___ to animals.',
    'A ___ driver stopped to help the lost child.',
    'Thank you for being so ___ to my sister.',
  ],
  [
    'The children caught butterflies with a ___.',
    'A large ___ was full of fish.',
    'A seal got stuck in a fishing ___.',
    'They pulled the ___ out of the water.',
    'The rabbit escaped through a hole in the ___.',
  ],
  [
    'The bird flew ___ when the cage opened.',
    'They cut the ropes and set him ___.',
    'The dog broke ___ from its chain.',
    'The prisoner was finally ___ after ten years.',
    'We opened the trap and let the mouse run ___.',
  ],
  [
    'I want to ___ close to the sea.',
    'My grandparents still ___ in the village.',
    'How many people ___ in this building?',
    'They plan to ___ abroad for a year.',
    'Where do you ___ during the school term?',
  ],
];
export const examples: Card[] = builtin.map(({ retentionGap, lemma, status, ...q }, i) => ({
  ...q,
  source: 'builtin',
  offset: positions(q.sentence, q.target)[0],
  reviews: [retentionGap, ...extra[i]],
}));

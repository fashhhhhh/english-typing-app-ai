import { normalize } from './cards.ts';
import type { StorageProvider, WordAnswer, WrongItem } from '../storage/types.ts';
import { failed, records } from './review.ts';

export type KeyError = { index: number; expected: string; typed: string };
export type Evidence =
  | ({ kind: 'key'; target: string } & KeyError)
  | { kind: 'whole'; target: string; submitted: string; gap: string }
  | { kind: 'legacy' | 'skipped' | 'revealed' };

export function explain(e: Evidence): string {
  if (e.kind === 'key') return '第 ' + (e.index + 1) + ' 位应为 ' + e.expected + '，实际按了 ' + e.typed + '。';
  if (e.kind === 'skipped') return '已跳过，建议重新拼写。';
  if (e.kind === 'revealed') return '看过答案，稍后再试一次。';
  if (e.kind !== 'whole') return '缺少逐词作答信息，暂时无法判断原因。';
  const a = normalize(e.target),
    b = normalize(e.submitted);
  if (a === b) return '拼写正确。';
  if (a === 'effect' && b === 'affect' && /\b(an?|the) (?:\w+ )?___ on\b/i.test(e.gap))
    return '这里需要名词 effect，表示影响。可能与动词 affect 混淆。';
  if (a === 'begin' && b === 'start') return 'start 也可能成立，可标记为合理替换。';
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (
    a.length === b.length &&
    i + 1 < a.length &&
    b[i] === a[i + 1] &&
    b[i + 1] === a[i] &&
    a.slice(i + 2) === b.slice(i + 2)
  )
    return '相邻字母可能换位了。你写的是 ' + b.slice(i, i + 2) + '，原词是 ' + a.slice(i, i + 2) + '。';
  if (a.length === b.length + 1 && a.slice(i + 1) === b.slice(i) && a[i - 1] === a[i])
    return '原词双写 ' + a[i] + '，这里少了一个 ' + a[i] + '。';
  return '从第 ' + (i + 1) + ' 位开始与指定词形不同。请核对拼写或标记合理替换。';
}

export function wordEvidence(a: WordAnswer | WrongItem): Evidence {
  if (a.mistake) return { kind: 'key', target: a.target, ...a.mistake };
  const outcome = 'lastOutcome' in a ? a.lastOutcome : 'outcome' in a ? a.outcome : undefined;
  return { kind: outcome === 'skipped' || outcome === 'revealed' ? outcome : 'legacy' };
}

export function rankedWrong<T extends WrongItem>(book: T[], now: number) {
  return book
    .filter((w) => w.type === 'word')
    .sort(
      (a, b) =>
        Number(b.nextReviewAt <= now) - Number(a.nextReviewAt <= now) ||
        b.wrongCount - a.wrongCount ||
        b.lastWrongAt - a.lastWrongAt,
    );
}

export interface PracticeItem extends WrongItem {
  cardId?: string;
  feedback?: string;
  focus?: number;
}

/** Keep every sense available for selection, without merging its history into the spelling book. */
export function practiceChoices(storage: StorageProvider, now: number): PracticeItem[] {
  const book = storage.getWrongBook().filter((w) => w.type === 'word');
  const learning = storage.getLearning();
  const context: PracticeItem[] = [];
  for (const r of records(learning)) {
    if (r.muted || !(r.sense.wrong || r.spell.wrong)) continue;
    const errors = learning.events.filter((e) => e.cardId === r.card.id && failed(e));
    const last = errors[errors.length - 1];
    if (!last) continue;
    const whole = last.skill === 'spell' && last.result === 'wrong' ? last.submitted : undefined;
    const submitted = whole && normalize(whole);
    const at = submitted ? Array.from(normalize(r.card.target)).findIndex((x, i) => submitted[i] !== x) : -1;
    context.push({
      id: 'sense:' + r.card.id,
      cardId: r.card.id,
      focus: at >= 0 ? at : undefined,
      feedback: whole
        ? explain({
            kind: 'whole',
            target: r.card.target,
            submitted: whole,
            gap: last.index >= 0 ? r.card.reviews[last.index] : r.card.gap,
          })
        : undefined,
      type: 'word',
      target: r.card.target,
      label: r.card.options[r.card.answer],
      wrongCount: new Set(errors.map((e) => e.session)).size,
      lastWrongAt: last.answered ?? last.at,
      nextReviewAt: Math.min(r.sense.wrong ? r.sense.due : Infinity, r.spell.wrong ? r.spell.due : Infinity),
      lastOutcome: last.result === 'skip' ? 'skipped' : last.result === 'revealed' ? 'revealed' : 'wrong',
    });
  }
  return rankedWrong([...book, ...context], now);
}

export function selectChoices(items: PracticeItem[], preferred = new Set<string>()) {
  const unique = new Map<string, PracticeItem>();
  for (const w of items) {
    const key = normalize(w.target);
    const previous = unique.get(key);
    if (!previous || (preferred.has(w.id) && !preferred.has(previous.id))) unique.set(key, w);
  }
  return [...unique.values()];
}

export function practicePool(storage: StorageProvider, now: number) {
  return selectChoices(practiceChoices(storage, now));
}

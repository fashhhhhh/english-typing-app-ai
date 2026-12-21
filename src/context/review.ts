import { examples, fingerprint, int, isCard, normalize, validId, type Card } from './cards.ts';
import { isObject } from '../storage/schema.ts';

export const DAY = 86400000;
export const TEN_MIN = 600000;
export type Skill = 'sense' | 'spell';
export type Outcome = 'right' | 'wrong' | 'skip' | 'revealed' | 'excluded';
export interface Exposure {
  id: string;
  session: string;
  cardId: string;
  skill: Skill;
  /** -1 原题，非负值指向未见过的复测句 */
  index: number;
  at: number;
  delay: number;
  hinted?: boolean;
  result?: Outcome;
  answered?: number;
  chosen?: number;
  submitted?: string;
  trimmed?: boolean;
}
export interface Learning {
  cards: Card[];
  events: Exposure[];
  muted: string[];
  viewed?: Record<string, number>;
}
export const emptyLearning = (): Learning => ({ cards: [], events: [], muted: [] });
export const allCards = (data: Learning) => [...examples, ...data.cards];
export const validAttempt = (e: Exposure) => e.result === 'right' || e.result === 'wrong';
export const failed = (e: Exposure) => ['skip', 'revealed', 'wrong'].includes(e.result ?? '');
export const independent = (e: Exposure) => e.index >= 0 && !e.hinted && e.delay >= TEN_MIN;
export const delayed = (e: Exposure) => independent(e) && e.delay >= DAY;
export const exposureTime = (e: Exposure) => e.answered ?? e.at;

export function isLearning(v: unknown): v is Learning {
  if (
    !isObject(v) ||
    !Array.isArray(v.cards) ||
    !v.cards.every(isCard) ||
    !Array.isArray(v.events) ||
    !Array.isArray(v.muted)
  )
    return false;
  const cards = [...examples, ...v.cards];
  const byId = new Map(cards.map((c) => [c.id, c]));
  if (
    byId.size !== cards.length ||
    new Set(cards.map((c) => c.senseKey)).size !== cards.length ||
    !v.muted.every((id) => byId.has(id))
  )
    return false;
  if (
    v.viewed !== undefined &&
    (!isObject(v.viewed) || !Object.entries(v.viewed).every(([id, t]) => byId.has(id) && int(t)))
  )
    return false;
  const seen = new Set<string>();
  const attempts = new Set<string>();
  return v.events.every((e) => {
    if (
      !isObject(e) ||
      !validId(e.cardId) ||
      !validId(e.session) ||
      (e.skill !== 'sense' && e.skill !== 'spell') ||
      e.id !== e.session + ':' + e.cardId + ':' + e.skill ||
      attempts.has(e.id)
    )
      return false;
    attempts.add(e.id);
    const card = byId.get(e.cardId);
    if (!card || !int(e.at) || !int(e.delay) || (e.hinted !== undefined && typeof e.hinted !== 'boolean'))
      return false;
    if (e.index !== -1) {
      const key = e.cardId + ':' + e.index;
      if (!int(e.index) || e.index >= card.reviews.length || seen.has(key)) return false;
      seen.add(key);
    }
    if (e.trimmed !== undefined && e.trimmed !== true) return false;
    if (e.result === undefined)
      return e.answered === undefined && e.chosen === undefined && e.submitted === undefined && !e.trimmed;
    if (
      !int(e.answered) ||
      typeof e.result !== 'string' ||
      !['right', 'wrong', 'skip', 'revealed', 'excluded'].includes(e.result)
    )
      return false;
    if (e.trimmed)
      return (
        e.skill === 'spell' &&
        ['right', 'wrong', 'excluded'].includes(e.result) &&
        e.submitted === undefined &&
        e.chosen === undefined
      );
    if (e.result === 'skip' || e.result === 'revealed') return e.chosen === undefined && e.submitted === undefined;
    if (e.skill === 'sense')
      return (
        int(e.chosen) &&
        e.chosen < 3 &&
        e.submitted === undefined &&
        e.result === (e.chosen === card.answer ? 'right' : 'wrong')
      );
    if (e.chosen !== undefined || typeof e.submitted !== 'string' || !e.submitted.trim() || e.submitted.length > 80)
      return false;
    return normalize(e.submitted) === normalize(card.target)
      ? e.result === 'right'
      : e.result === 'wrong' || e.result === 'excluded';
  });
}

export function progress(events: Exposure[], skill: Skill) {
  let due = 0,
    stage = 0,
    wrong = false;
  for (const e of events) {
    if (e.skill !== skill || !e.result || e.result === 'excluded') continue;
    const time = exposureTime(e);
    if (failed(e)) {
      wrong = true;
      stage = 0;
      due = time + TEN_MIN;
    } else if (independent(e) && due && e.at >= due) {
      stage = Math.min(stage + 1, 3);
      due = stage === 3 ? 0 : time + (stage === 1 ? DAY : 3 * DAY);
      if (stage === 3) wrong = false;
    } else if (!due && !stage) due = time + DAY;
  }
  return { due, stage, wrong };
}

export function records(data: Learning) {
  const byId = new Map<string, Exposure[]>();
  const cards = allCards(data);
  const lookup = new Map(cards.map((c) => [c.id, c]));
  const used = new Set<string>();
  for (const e of data.events) {
    const c = lookup.get(e.cardId)!;
    const prompt = e.index >= 0 ? c.reviews[e.index] : e.skill === 'sense' ? c.sentence : c.gap;
    used.add(fingerprint(prompt.replace('___', c.target)));
    if (!byId.has(e.cardId)) byId.set(e.cardId, []);
    byId.get(e.cardId)!.push(e);
  }
  return cards
    .filter((c) => byId.has(c.id))
    .map((card) => {
      const events = byId.get(card.id)!;
      const index = card.reviews.findIndex((s) => !used.has(fingerprint(s.replace('___', card.target))));
      const sense = progress(events, 'sense'),
        spell = progress(events, 'spell');
      // Even a different sense with the same spelling can prime a spelling answer.
      const last = events.reduce((time, e) => Math.max(time, exposureTime(e)), data.viewed?.[card.id] ?? 0);
      return { card, sense, spell, last, index, muted: data.muted.includes(card.id) };
    });
}

// Both the reminder and the queue respect the last exposure to every sense of the spelling.
export function reviewSchedule(rows: ReturnType<typeof records>, skill: Skill) {
  const quietUntil = new Map<string, number>();
  for (const r of rows) {
    const word = normalize(r.card.target);
    quietUntil.set(word, Math.max(quietUntil.get(word) ?? 0, r.last + TEN_MIN));
  }
  return rows
    .filter((r) => !r.muted && r.index >= 0 && r[skill].due)
    .map((r) => ({ ...r, readyAt: Math.max(r[skill].due, quietUntil.get(normalize(r.card.target))!) }));
}

export function eligible(data: Learning, skill: Skill, now: number) {
  return reviewSchedule(records(data), skill)
    .filter((r) => r.readyAt <= now)
    .sort((a, b) => Number(b[skill].wrong) - Number(a[skill].wrong) || a[skill].due - b[skill].due);
}

export function expose(
  data: Learning,
  session: string,
  card: Card,
  skill: Skill,
  now: number,
  review = false,
): Exposure | undefined {
  const id = session + ':' + card.id + ':' + skill;
  const existing = data.events.find((e) => e.id === id);
  if (existing) return existing;
  let index = -1,
    delay = 0;
  if (review) {
    const next = eligible(data, skill, now).find((r) => r.card.id === card.id);
    if (!next || data.events.some((e) => e.session === session && e.cardId === card.id)) return;
    index = next.index;
    const last = records(data)
      .filter((r) => normalize(r.card.target) === normalize(card.target))
      .map((r) => r.last);
    delay = now - Math.max(...last);
  }
  const e = { id, session, cardId: card.id, skill, index, at: now, delay };
  data.events.push(e);
  return e;
}

export type Response =
  | { action: 'skip' | 'revealed' | 'exclude' | 'hint' }
  | { action: 'submit'; value: string | number };
export function respond(data: Learning, id: string, response: Response, now: number) {
  const e = data.events.find((item) => item.id === id);
  if (!e) return;
  if (response.action === 'exclude' && e.skill === 'spell' && e.result === 'wrong') e.result = 'excluded';
  if (e.result || response.action === 'exclude') return;
  if (response.action === 'hint') {
    e.hinted = true;
    return;
  }
  const card = allCards(data).find((c) => c.id === e.cardId)!;
  if (e.index >= 0) {
    const related = new Set(
      allCards(data)
        .filter((c) => normalize(c.target) === normalize(card.target))
        .map((c) => c.id),
    );
    if (
      data.events.some((other) => other.id !== id && exposureTime(other) >= e.at && related.has(other.cardId)) ||
      Object.entries(data.viewed ?? {}).some(([k, t]) => related.has(k) && t >= e.at)
    )
      e.hinted = true;
  }
  if (response.action === 'submit') {
    const value = response.value;
    if (e.skill === 'sense' && int(value) && value < 3) {
      e.chosen = value;
      e.result = card.answer === value ? 'right' : 'wrong';
    } else if (e.skill === 'spell' && typeof value === 'string' && value.trim() && value.length <= 80) {
      e.submitted = value.trim();
      e.result = normalize(card.target) === normalize(value) ? 'right' : 'wrong';
    } else return;
  } else e.result = response.action;
  e.answered = now;
  // Retain scores and seen-sentence identity. Bound verbatim whole-word submissions separately.
  let kept = 0;
  for (let i = data.events.length - 1; i >= 0; i--) {
    const item = data.events[i];
    if (item.submitted !== undefined && ++kept > 200) {
      delete item.submitted;
      item.trimmed = true;
    }
  }
}

export function metrics(data: Learning, skill: Skill) {
  const tests = data.events.filter((e) => e.skill === skill && e.index >= 0 && e.delay >= DAY);
  const scored = tests.filter((e) => delayed(e) && validAttempt(e));
  return {
    shown: tests.length,
    scored: scored.length,
    right: scored.filter((e) => e.result === 'right').length,
    skipped: tests.filter((e) => e.result === 'skip').length,
    revealed: tests.filter((e) => e.result === 'revealed').length,
    hinted: tests.filter((e) => e.hinted).length,
    excluded: tests.filter((e) => e.result === 'excluded').length,
  };
}

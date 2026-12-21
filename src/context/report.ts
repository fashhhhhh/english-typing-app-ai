import type { Meta } from './contracts.ts';
import type { Source } from './cards.ts';
import { allCards, metrics, type Learning } from './review.ts';

// Unconfirmed tasks live in memory only. Do not attach prompts, personal text or submitted answers.
type Status = 'entered' | 'requested' | 'cancelled' | 'invalid' | 'failed' | 'returned' | 'saved';
type Task = {
  entry: 'studio' | 'assistant';
  source?: Source;
  status: Status;
  requested: number;
  valid: number;
  attempts: number;
  saved: number;
  failures: number;
  elapsedMs: number;
  model?: string;
  version?: string;
  tokens?: number | null;
};
const tasks = new Map<string, Task>();
export function enter(id: string, entry: Task['entry']) {
  if (tasks.has(id)) return;
  tasks.set(id, {
    entry,
    status: 'entered',
    requested: 0,
    valid: 0,
    attempts: 0,
    saved: 0,
    failures: 0,
    elapsedMs: 0,
  });
}
export function observe(id: string, status: Status, count = 0, source?: Source, elapsed = 0, meta?: Meta) {
  const task = tasks.get(id);
  if (!task || task.status === 'saved') return;
  task.status = status;
  task.elapsedMs += Math.max(0, elapsed);
  if (source) task.source = source;
  if (status === 'requested') {
    task.attempts++;
    task.requested = count;
  }
  if (status === 'returned') task.valid = count;
  if (status === 'saved') task.saved = count;
  if (status === 'failed' || status === 'invalid') task.failures++;
  if (meta) {
    task.model = meta.model;
    task.version = meta.version;
    task.tokens = meta.tokens === null || task.tokens === null ? null : (task.tokens ?? 0) + meta.tokens;
  }
}
export function clearReport() {
  tasks.clear();
}
export function report(data: Learning) {
  const cards = allCards(data);
  const groups = new Map<string, typeof cards>();
  for (const card of cards) {
    const id = card.group || card.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(card);
  }
  const summary = (list: typeof cards) => {
    const ids = new Set(list.map((c) => c.id));
    const events = data.events.filter((e) => ids.has(e.cardId) && e.result);
    return {
      questions: list.length,
      completed: list.every(
        (c) =>
          events.some((e) => e.cardId === c.id && e.skill === 'sense') &&
          (!c.gap || events.some((e) => e.cardId === c.id && e.skill === 'spell')),
      ),
      retested: events.some((e) => e.index >= 0),
    };
  };
  return {
    currentTab: [...tasks].map(([id, t]) => ({
      ...t,
      costPerQuestion: null,
      ...(groups.has(id) ? summary(groups.get(id)!) : {}),
    })),
    savedAndBuiltin: [...groups.values()].map((list) => ({
      sources: [...new Set(list.map((c) => c.source))],
      ...summary(list),
    })),
    sense: metrics(data, 'sense'),
    spelling: metrics(data, 'spell'),
  };
}

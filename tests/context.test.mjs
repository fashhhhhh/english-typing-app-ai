import { test } from 'node:test';
import assert from 'node:assert/strict';
import { examples, isCard, normalize, positions, validGap } from '../src/context/cards.ts';
import {
  DAY,
  TEN_MIN,
  eligible,
  emptyLearning,
  expose,
  isLearning,
  metrics,
  records,
  reviewSchedule,
  respond,
} from '../src/context/review.ts';
import { loadArticle } from '../src/services/articleService.ts';
import { LocalStorageProvider } from '../src/storage/localProvider.ts';
import { enter, observe, report, clearReport } from '../src/context/report.ts';

const match = examples[0];
test('reopening answers delays eligibility, repeated sentences across saved groups stay seen', () => {
  const d = emptyLearning();
  const clone = { ...match, id: 'other', senseKey: 'separate', source: 'local' };
  d.cards.push(clone);
  for (const c of [match, clone]) answer(d, expose(d, 'a', c, 'spell', 1), 'match', 1);
  d.viewed = { [clone.id]: DAY };
  assert.equal(eligible(d, 'spell', DAY + 2).length, 0);
  const e = expose(d, 'b', match, 'spell', DAY + TEN_MIN, true);
  assert.equal(e.delay, TEN_MIN);
  assert.equal(records(d)[1].index, 1);
  assert.ok(isLearning(d));
});

test('schedule uses the latest exposure of a homograph without revealing answers or changing storage', () => {
  const d = emptyLearning();
  answer(d, expose(d, 'early', examples[1], 'spell', 100), 'ligh', 101);
  expose(d, 'later', examples[2], 'sense', 500);
  const snapshot = JSON.stringify(d);
  const due = reviewSchedule(records(d), 'spell');
  assert.equal(due[0].readyAt, 500 + TEN_MIN);
  assert.equal(eligible(d, 'spell', 499 + TEN_MIN).length, 0);
  assert.equal(eligible(d, 'spell', 500 + TEN_MIN).length, 1);
  assert.equal(JSON.stringify(d), snapshot);
  d.muted.push(examples[1].id);
  assert.deepEqual(reviewSchedule(records(d), 'spell'), []);
});

test('redacted metrics deduplicate tasks, never export prompts, words or raw submissions', () => {
  const d = emptyLearning();
  answer(d, expose(d, 'private-session', match, 'spell', 1), 'private-answer', 1);
  enter('secret-id', 'studio');
  enter('secret-id', 'studio');
  observe('secret-id', 'requested', 2, 'local');
  observe('secret-id', 'returned', 2, 'local');
  observe('secret-id', 'saved', 1);
  observe('secret-id', 'saved', 5);
  const r = report(d);
  assert.equal(r.currentTab.length, 1);
  assert.equal(r.currentTab[0].saved, 1);
  assert.doesNotMatch(JSON.stringify(r), /private|secret-id|match|doorway/);
  clearReport();
  assert.equal(report(d).currentTab.length, 0);
});

test('cap raw inputs at 200, preserve scores and keep corrupted storage intact', () => {
  const d = emptyLearning();
  for (let i = 0; i < 205; i++) answer(d, expose(d, 's' + i, match, 'spell', i), 'miss', i);
  assert.equal(d.events.filter((e) => e.submitted).length, 200);
  assert.equal(d.events.filter((e) => e.result === 'wrong').length, 205);
  assert.ok(isLearning(d));
  globalThis.window = {
    localStorage: { getItem: () => '{', setItem: () => assert.fail('overwrote damaged storage') },
  };
  assert.equal(new LocalStorageProvider().saveLearning(d), false);
});
const answer = (d, e, value, t) => respond(d, e.id, { action: 'submit', value }, t);

test('12 original anchors, 72 unseen sentences, repeated positions and keyboard equivalence', async () => {
  for (const c of examples) {
    assert.ok(isCard(c), c.id);
    const a = await loadArticle(c.articleId, { getCustomArticles: () => [] });
    assert.ok(a.paragraphs[c.paragraph - 1].en.includes(c.sentence));
    assert.equal(c.reviews.length, 6);
  }
  assert.deepEqual(positions('Hand a hand to the handler.', 'hand'), [0, 7]);
  assert.equal(normalize('  You’ll—See '), "you'll-see");
  for (const gap of ['___', 'A ___ and a ___.', 'A match ___.', match.sentence.replace('match', '___')])
    assert.equal(validGap(gap, match.target, match.sentence), false);
});

test('S07–09 independent senses, training spelling cannot override first choice after reload', () => {
  const d = emptyLearning();
  for (const c of examples.slice(1, 3)) {
    const e = expose(d, 's', c, 'sense', 10);
    answer(d, e, 2, 11);
    answer(d, e, c.answer, 12);
    const s = expose(d, 's', c, 'spell', 13);
    answer(d, s, '  LIGHT ', 14);
  }
  const copy = JSON.parse(JSON.stringify(d));
  assert.ok(isLearning(copy));
  assert.equal(expose(copy, 's', examples[2], 'sense', 20).result, 'wrong');
  assert.deepEqual(
    records(copy).map((r) => [r.sense.wrong, r.spell.stage]),
    [
      [false, 0],
      [true, 0],
    ],
  );
  assert.equal(metrics(copy, 'spell').scored, 0);
  assert.equal(copy.events.length, 4);
});

test('S10 first exposure consumes a sentence even on abandonment, hints and alternate words are excluded', () => {
  const d = emptyLearning();
  const c = { ...match, id: 'x', senseKey: 'x', reviews: match.reviews.slice(0, 3) };
  d.cards.push(c);
  answer(d, expose(d, 'a', c, 'spell', 0), 'match', 0);
  assert.equal(expose(d, 'b', c, 'spell', DAY - 1, true), undefined);
  expose(d, 'b', c, 'spell', DAY, true);
  const hint = expose(d, 'c', c, 'spell', DAY * 2, true);
  respond(d, hint.id, { action: 'hint' }, DAY * 2);
  answer(d, hint, 'match', DAY * 2);
  const alt = expose(d, 'd', c, 'spell', DAY * 3, true);
  answer(d, alt, 'stick', DAY * 3);
  respond(d, alt.id, { action: 'exclude' }, DAY * 3);
  assert.equal(metrics(d, 'spell').excluded, 1);
  assert.equal(metrics(d, 'spell').scored, 0);
  assert.equal(records(d)[0].spell.stage, 0);
  assert.equal(eligible(d, 'spell', DAY * 4).length, 0);
  assert.ok(isLearning(d));
});

test('10 minute consolidation, 1 and 3 day checks only count unseen eligible first answers', () => {
  const d = emptyLearning();
  respond(d, expose(d, 's', match, 'spell', 0).id, { action: 'revealed' }, 0);
  assert.equal(eligible(d, 'spell', TEN_MIN - 1).length, 0);
  for (const t of [TEN_MIN, TEN_MIN + DAY, TEN_MIN + DAY * 4]) {
    const e = expose(d, 'r' + t, match, 'spell', t, true);
    answer(d, e, 'Match', t);
    answer(d, e, 'wrong', t);
  }
  assert.equal(records(d)[0].spell.stage, 3);
  assert.equal(records(d)[0].spell.wrong, false);
  assert.equal(metrics(d, 'spell').right, 2);
  assert.ok(isLearning(d));
});

test('S21–22 pack write rollback, retry, duplicate save, legacy and v2 validation', () => {
  const db = new Map();
  let fail = 'ai_eta_context';
  const localStorage = {
    getItem: (k) => db.get(k) ?? null,
    setItem: (k, v) => {
      if (k === fail) throw Error('full');
      db.set(k, v);
    },
    removeItem: (k) => db.delete(k),
  };
  globalThis.window = Object.assign(new EventTarget(), { localStorage });
  const storage = new LocalStorageProvider();
  const c = { ...match, id: 'x', articleId: 'new', paragraph: 1, senseKey: 'new:x', source: 'manual' };
  const a = {
    id: 'new',
    title: 'A',
    titleEn: '',
    level: 'basic',
    intro: '',
    author: '',
    createdAt: 1,
    paragraphs: [{ en: c.sentence, zh: '' }],
  };
  assert.equal(storage.savePack([c], a), false);
  assert.equal(db.size, 0);
  fail = '';
  assert.equal(storage.savePack([c], a), true);
  assert.equal(storage.savePack([c], a), true);
  assert.equal(storage.getCustomArticles().length, 1);
  const backup = storage.exportBackup();
  assert.equal(storage.restoreBackup(backup).ok, true);
  for (const version of [1, undefined]) {
    assert.equal(
      storage.restoreBackup(JSON.stringify({ app: 'typeenglish', version, data: { eta_history: [] } })).ok,
      true,
    );
    assert.equal(storage.getLearning().cards.length, 1);
  }
  const bad = JSON.parse(backup);
  bad.data.eta_context.cards[0].offset = 7;
  assert.equal(storage.restoreBackup(JSON.stringify(bad)).ok, false);
  assert.equal(storage.getLearning().cards[0].offset, c.offset);
  assert.deepEqual(storage.getProgress(), []);
});

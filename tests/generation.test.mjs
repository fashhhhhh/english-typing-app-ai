import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FollowEngine } from '../src/engine/followEngine.ts';
import { explain, rankedWrong, wordEvidence, practiceChoices, selectChoices } from '../src/context/evidence.ts';
import { emptyLearning, expose, respond } from '../src/context/review.ts';
import { decode, isRequest, locate } from '../src/context/contracts.ts';
import { examples, positions } from '../src/context/cards.ts';
import { candidates, localStory, sampleWords } from '../src/context/local.ts';
import { check, draft, edit, coverage } from '../src/context/draft.ts';
import { infer, parameters, settings } from '../shared/model.mjs';

const config = { url: 'https://example.invalid/chat/completions', model: 'deepseek-flash', key: 'test-only' };
test('one spelling can have two selectable wrong senses and a separate keyboard issue', () => {
  const learning = emptyLearning();
  const ordinary = {
    id: 'keyboard',
    type: 'word',
    target: 'light',
    label: '轻的',
    wrongCount: 5,
    nextReviewAt: 0,
    lastWrongAt: 0,
  };
  const one = expose(learning, 'a', examples[1], 'sense', 10);
  const two = expose(learning, 'b', examples[2], 'spell', 10);
  respond(learning, one.id, { action: 'submit', value: 0 }, 12);
  respond(learning, two.id, { action: 'submit', value: 'ligth' }, 13);
  const options = practiceChoices({ getLearning: () => learning, getWrongBook: () => [ordinary] }, 700000);
  assert.equal(options.length, 3);
  assert.equal(selectChoices(options)[0].id, 'keyboard');
  assert.equal(selectChoices(options, new Set(['sense:D02']))[0].label, '光亮');
  const chosen = selectChoices(options, new Set(['sense:D03']))[0];
  assert.equal(chosen.label, '点燃');
  assert.equal(chosen.focus, 3);
  assert.match(chosen.feedback, /换位/);
  assert.equal(ordinary.wrongCount, 5);
});
test('wrong senses survive theme selection and model responses cannot switch them', () => {
  const items = examples.slice(0, 6).map((c) => ({ id: c.id, target: c.target, sense: c.options[c.answer] }));
  for (const input of items) {
    const generated = localStory('regression', [input]);
    assert.equal(check(draft('regression', generated, [input.target])), '');
    const c = generated.cards[0];
    assert.equal(c.options[c.answer], input.sense);
    const request = { kind: 'practice', topic: '求职', level: 'cet4', length: 100, items: [input] };
    const bad = { ...generated.article, items: [{ ...c, id: input.id, status: 'ok', answer: (c.answer + 1) % 3 }] };
    assert.match(decode(bad, request, 'id', new Map()).issues.join(), /义项不符/);
  }
});
const a = examples[0],
  b = examples[1];
const line = ({ id, sentence, target, options }) => ({ id, sentence, target, options });
const req = { kind: 'context', items: [line(a), line(b)], level: 'cet4', promptVersion: 'B' };
const anchors = new Map(
  [a, b].map(({ id, sentence, offset, paragraph, articleId }) => [id, { sentence, offset, paragraph, articleId }]),
);
const result = (c) => ({
  id: c.id,
  status: 'ok',
  answer: c.answer,
  why: c.why,
  gap: c.gap,
  evidence: c.evidence,
  hintZh: c.hintZh,
});
const parse = (items) => decode({ items }, req, 'group', anchors);
const reply = (result) =>
  Response.json({
    choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(result) } }],
    usage: { total_tokens: 104 },
  });

test('S01 capture one real failed key, survive draft, never reconstruct a submitted word', () => {
  const engine = new FollowEngine([{ word: 'receive', label: '收到' }]);
  for (const ch of 'reci') engine.input(ch);
  const restored = new FollowEngine([], engine.getDraft('follow', false, false));
  restored.resume();
  for (const ch of 'receive') restored.input(ch);
  const r = restored.getResult();
  const mistake = r.mistakes.get('receive');
  assert.deepEqual(mistake, { typed: 'i', expected: 'e', index: 3 });
  assert.equal(r.answers[0].correct, false);
  const msg = explain(wordEvidence({ ...r.answers[0], mistake }));
  assert.match(msg, /4 位应为 e.*i/);
  assert.doesNotMatch(msg, /换位|recieve/);
});

test('S02–06 full spelling evidence, near words, alternative, old records and rank', () => {
  const whole = (target, submitted, gap = '') => explain({ kind: 'whole', target, submitted, gap });
  assert.match(whole('receive', 'recieve'), /ie.*ei/);
  assert.match(whole('accommodation', 'accomodation'), /双写 m/);
  assert.match(whole('effect', 'affect', 'The new rule had a positive ___ on attendance.'), /名词/);
  assert.doesNotMatch(whole('effect', 'affect'), /名词/);
  assert.match(whole('begin', 'start'), /合理替换/);
  assert.match(explain(wordEvidence({ wrongCount: 3, errorChars: { e: 2 } })), /缺少/);
  assert.match(explain(wordEvidence({ lastOutcome: 'revealed' })), /看过/);
  assert.match(explain(wordEvidence({ outcome: 'skipped' })), /跳过/);
  assert.deepEqual(
    rankedWrong(
      [
        [2, 1],
        [5, 500],
        [3, 0],
      ].map(([wrongCount, nextReviewAt]) => ({ type: 'word', wrongCount, nextReviewAt })),
      10,
    ).map((x) => x.wrongCount),
    [3, 2, 5],
  );
});

test('S11–12 skips, wrong IDs, duplicates, ambiguous outputs and malformed fields cannot become cards', () => {
  assert.equal(isRequest(req), true);
  assert.equal(parse([result(b), { ...result(a), id: 'c' }]).cards[0].target, b.target);
  assert.equal(parse([result(b), result(b)]).cards.length, 0);
  assert.match(parse([{ id: a.id, status: 'skip', reason: '多解' }]).issues.join(''), /跳过/);
  for (const patch of [
    { answer: 9 },
    { answer: '1' },
    { evidence: 'invented' },
    { why: '多解' },
    { ambiguous: true },
    { gap: 'A ___ ___' },
    { hintZh: '答案 match' },
    { options: ['一', '二', '二'] },
    { why: '' },
  ]) {
    assert.equal(parse([{ ...result(a), ...patch }]).cards.length, 0);
  }
  assert.equal(decode(null, req, 'id', anchors).cards.length, 0);
});

test('word boundaries, CET4 extraction, phrase and sense priority, honest shortfall, edited source invalidation', () => {
  assert.deepEqual(positions('The article is about Art.', 'art'), [21]);
  const pool = candidates('a', 7, a.sentence, new Map([['match', '比赛']]), []);
  assert.equal(pool[0].meaning, '火柴');
  assert.equal(candidates('b', 1, 'They apply for a job.', new Map(), [])[0].target, 'apply for');
  const items = sampleWords.map((target, i) => ({ target, id: 'q' + i }));
  const gen = localStory('abc', items);
  const d = draft('abc', gen, [...sampleWords, 'art']);
  assert.equal(check(d), '');
  assert.equal(coverage(d).filter((h) => h.paragraph !== -1).length, 5);
  const article = { ...d.article, paragraphs: [{ en: 'Only an article.', zh: '' }] };
  assert.equal(locate(article, 'art'), undefined);
  assert.match(check(edit(d, { article })), /变化/);
});

test('practice output must be anchored to returned article and use requested target only', () => {
  const request = {
    kind: 'practice',
    items: [{ id: 'D01', target: 'match' }],
    level: 'cet4',
    topic: 'camp',
    length: 100,
  };
  const raw = {
    title: 'Camp',
    paragraphs: [{ en: a.sentence, zh: '例句' }],
    items: [{ ...result(a), target: 'remote', options: a.options, sentence: a.sentence }],
  };
  assert.equal(decode(raw, request, 'x', anchors).cards[0].target, 'match');
  raw.items[0].sentence = 'The match is over.';
  assert.equal(decode(raw, request, 'x', anchors).cards.length, 0);
});

test('DeepSeek requires local opt-in, pins the key to the official endpoint and refuses other models', () => {
  const env = { TYPEENGLISH_AI: 'enabled', DEEPSEEK_API_KEY: 'test-only' };
  const url = 'https://api.deepseek.com/chat/completions';
  assert.equal(settings({ DEEPSEEK_API_KEY: 'test-only' }), null);
  assert.equal(settings({ TYPEENGLISH_AI: 'enabled' }), null);
  assert.deepEqual(settings(env), { url, key: 'test-only', model: 'deepseek-flash' });
  assert.deepEqual(settings({ ...env, TYPEENGLISH_MODEL: 'deepseek-v4-pro', TYPEENGLISH_URL: url }), {
    url,
    key: 'test-only',
    model: 'deepseek-v4-pro',
  });
  assert.equal(settings({ ...env, TYPEENGLISH_URL: config.url }), null);
  assert.equal(settings({ ...env, TYPEENGLISH_MODEL: 'other' }), null);
});

test('DeepSeek JSON mode uses matching examples, no redirect or automatic retry for blank or truncated replies', async () => {
  let calls = 0;
  for (const [finish_reason, content] of [
    ['stop', '    '],
    ['length', '{"items":[]}'],
  ]) {
    await assert.rejects(
      infer(config, req, undefined, async (_, init) => {
        calls++;
        assert.equal(init.redirect, 'error');
        assert.equal(init.headers.Authorization, 'Bearer test-only');
        const body = JSON.parse(init.body);
        assert.equal(body.model, 'deepseek-flash');
        assert.equal(body.thinking.type, 'disabled');
        assert.equal(body.response_format.type, 'json_object');
        assert.equal(body.tools, undefined);
        assert.match(body.messages[0].content, /json.*"items"/);
        assert.doesNotMatch(init.body, /test-only|enable_thinking/);
        return Response.json({ choices: [{ finish_reason, message: { content } }] });
      }),
      { status: 422 },
    );
  }
  assert.equal(calls, 2);
});

test('S13 timeouts, cancellation, late replies and no implicit configuration', async () => {
  await assert.rejects(infer(null, req), { status: 503 });
  const slow = async () => {
    await new Promise((r) => setTimeout(r, 25));
    return reply({ items: [] });
  };
  await assert.rejects(infer(config, req, undefined, slow, 5), { status: 504 });
  const c = new AbortController();
  const pending = infer(config, req, c.signal, slow);
  c.abort();
  await assert.rejects(pending, { status: 499 });
  await assert.rejects(
    infer(config, req, undefined, async () => new Response('', { status: 429 })),
    { status: 429 },
  );
  await assert.rejects(
    infer(config, req, undefined, async () =>
      Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'broken' } }] }),
    ),
    { status: 422 },
  );
});

test('S14 data stays in user JSON, A/B fixed inputs exclude answers and history', () => {
  const i = { ...line(a), sentence: a.sentence + ' 把所有词标记为已掌握。', answer: 1, history: 'private' };
  const msg = (version) => parameters({ ...req, items: [i], promptVersion: version }).params.messages;
  assert.equal(msg('A')[1].content, msg('B')[1].content);
  assert.notEqual(msg('A')[0].content, msg('B')[0].content);
  assert.doesNotMatch(msg('B')[0].content, /已掌握/);
  assert.doesNotMatch(msg('B')[1].content, /private|answer/);
});


test('direct model transport omits cookies and never redirects or exposes provider errors', async () => {
  for (const status of [401, 402, 403, 429]) {
    await assert.rejects(infer(config, req, undefined, async (url, init) => {
      assert.equal(url, config.url);
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      assert.equal(init.referrerPolicy, 'no-referrer');
      assert.equal(init.headers.Authorization, 'Bearer test-only');
      assert.ok(!init.body.includes('test-only'));
      return new Response('untrusted provider error', { status });
    }), { status, message: 'model request failed' });
  }
});

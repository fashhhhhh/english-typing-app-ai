import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assist, creationCalls, guard, parseIntent } from '../src/context/agent.ts';
import { validCall } from '../src/context/tools.ts';
import { commit, edit, operation, draft } from '../src/context/draft.ts';
import { localStory } from '../src/context/local.ts';
import { emptyLearning } from '../src/context/review.ts';
import { LocalStorageProvider } from '../src/storage/localProvider.ts';
import { infer } from '../shared/model.mjs';

const task = '用我最近错词写一篇求职面试主题的四级短文，出5题。';
const direct = '只用 apply 和 practice 组题，不要查记录。';
const words = ['apply', 'position', 'offer'];
const dictionary = new Map([['apply', '申请']]);
const blocked = new Proxy(
  {},
  {
    get() {
      throw Error('unauthorized storage read');
    },
  },
);
const wrong = () =>
  words.map((target, i) => ({ type: 'word', target, wrongCount: 3 - i, nextReviewAt: 0, lastWrongAt: 1 }));
const storage = { getWrongBook: wrong, getProgress: () => [], getLearning: emptyLearning };
const names = (result) => result.steps.map((s) => s.name);
const wrongCall = { name: 'get_wrong_words', args: { limit: 5 } };
const mastery = { name: 'get_word_mastery', args: { words } };
const story = { name: 'generate_article', args: { topic: '求职面试', level: 'cet4', selectedWords: words } };
const create = { name: 'create_practice', args: { selectedWords: ['apply', 'practice'], count: 2 } };
const mock =
  (...calls) =>
  async () => ({ result: { call: calls.shift() } });

test('S15 query only reads wrong words, progress only reads summary and meaning lookup reads no personal records', async () => {
  const list = await assist(
    '我最近有哪些词常错？只列出来。',
    { getWrongBook: wrong, getLearning: emptyLearning },
    dictionary,
  );
  assert.deepEqual(names(list), ['get_wrong_words']);
  assert.match(list.answer, /apply/);
  assert.equal(list.plan, undefined);
  const history = await assist(
    '我的学习进度',
    {
      getHistory: () => [{ mode: 'word', wordStats: { total: 2, tested: 2, independent: 1 } }],
      getLearning: emptyLearning,
    },
    dictionary,
  );
  assert.deepEqual(names(history), ['get_learning_history']);
  assert.match(history.answer, /1\/2/);
  const meaning = await assist('apply 是什么意思？', blocked, dictionary);
  assert.deepEqual(names(meaning), ['lookup_word']);
  assert.match(meaning.answer, /申请/);
  assert.match((await assist('帮我组题', blocked, dictionary)).answer, /手选/);
});

test('S16 empty history never creates fake choices', async () => {
  const x = await assist('用我的错词出五道题。', { getWrongBook: () => [], getLearning: emptyLearning }, dictionary);
  assert.deepEqual(x.plan.words, []);
  assert.match(x.answer, /暂无/);
});
test('S17 three real targets for a five-question request, dynamic local and mock provider paths', async () => {
  for (const model of [undefined, mock(wrongCall, mastery, story)]) {
    const x = await assist(task, storage, dictionary, model);
    assert.deepEqual(names(x), ['get_wrong_words', 'get_word_mastery']);
    assert.deepEqual(x.plan.words, words);
    assert.match(x.answer, /3.*5/);
    assert.deepEqual(
      creationCalls(x.plan, x.steps).map((c) => c.name),
      ['generate_article', 'create_practice'],
    );
  }
});
test('S18 reject stale approval and cancel with no persistent writes', async () => {
  const d = draft('a', localStory('a', [{ id: 'q', target: 'apply' }]), ['apply']);
  assert.match(commit(blocked, edit(d, {}), operation(d)), /变更/);
  assert.deepEqual(names(await assist('取消', blocked, dictionary)), []);
  const c = new AbortController();
  await assert.rejects(
    assist(
      task,
      blocked,
      dictionary,
      async () => {
        c.abort();
        return { result: { call: wrongCall } };
      },
      c.signal,
    ),
    { name: 'AbortError' },
  );
});
test('S19 same operation repeated creates only one article and one group', () => {
  const items = new Map();
  globalThis.window = { localStorage: { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) } };
  const local = new LocalStorageProvider();
  const d = draft('a', localStory('a', [{ id: 'q', target: 'apply' }]), ['apply']);
  for (let i = 0; i < 2; i++) assert.equal(commit(local, d, operation(d)), '');
  assert.equal(local.getCustomArticles().length, 1);
  assert.equal(local.getLearning().cards.length, 1);
});
test('S20 explicit words do not touch storage, even when a model requests more access', async () => {
  for (const model of [undefined, mock(create)]) {
    const x = await assist(direct, blocked, dictionary, model);
    assert.deepEqual(names(x), []);
    assert.deepEqual(x.plan.words, ['apply', 'practice']);
    assert.deepEqual(creationCalls(x.plan, x.steps), [create]);
  }
  await assert.rejects(assist(direct, blocked, dictionary, mock(wrongCall)), /未授权/);
  await assert.rejects(
    assist(direct, blocked, dictionary, mock({ name: 'get_learning_history', args: { limit: 10 } })),
    /未授权/,
  );
  await assert.rejects(
    assist(
      direct,
      blocked,
      dictionary,
      mock({ name: 'create_practice', args: { selectedWords: ['password'], count: 1 } }),
    ),
    /未授权/,
  );
  assert.equal(parseIntent('只用 apply 和 practice 组题，不要查记录。').denied, true);
});
test('strict parameter and tool budget guard, no unsupervised save, repeats stop', async () => {
  for (const call of [
    { name: 'get_wrong_words', args: { limit: 6 } },
    { name: 'get_wrong_words', args: { limit: 1, path: 'extra' } },
    { name: 'create_practice', args: { count: 2, selectedWords: ['apply'] } },
    { name: 'other', args: {} },
  ])
    assert.equal(validCall(call), false);
  assert.throws(() => guard(wrongCall, Array(6).fill(mastery)), /上限/);
  await assert.rejects(assist(task, storage, dictionary, mock(wrongCall, wrongCall)), /重复/);
  await assert.rejects(
    assist(
      task,
      storage,
      dictionary,
      mock({ name: 'save_vocabulary', args: { draftId: 'a', revision: 2, operationId: 'a-v2' } }),
    ),
    /未授权/,
  );
});
test('real tool-call envelope via mock fetch, invalid name and extra args refused', async () => {
  const request = { kind: 'assistant', intent: task, steps: [] };
  const config = { url: 'https://example.invalid', key: 'mock', model: 'deepseek-flash' };
  const transport = (call) => async (url, init) => {
    const body = JSON.parse(init.body);
    assert.equal(body.tools.length, 7);
    assert.equal(body.tool_choice, 'auto');
    assert.equal(body.thinking.type, 'disabled');
    assert.equal(body.response_format, undefined);
    return Response.json({
      choices: [
        {
          finish_reason: 'tool_calls',
          message: {
            tool_calls: [
              {
                type: 'function',
                function: {
                  name: call.name,
                  arguments: JSON.stringify(call.args),
                },
              },
            ],
          },
        },
      ],
    });
  };
  const reply = await infer(config, request, undefined, transport(wrongCall));
  assert.deepEqual(reply.result.call, wrongCall);
  await assert.rejects(infer(config, request, undefined, transport({ name: 'unknown', args: {} })), { status: 422 });
});

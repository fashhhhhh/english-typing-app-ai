import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import inputs from '../eval/input.json' with { type: 'json' };
import { evaluateBatches } from '../eval/run.mjs';
import { parameters } from '../shared/model.mjs';

test('evaluation validates all 20 fixed inputs before sending, with matching A/B batches and 8 requests at most', async () => {
  const requests = [],
    snapshots = [];
  const run = (data) =>
    evaluateBatches(
      data,
      async (req) => {
        const user = JSON.parse(parameters(req).params.messages[1].content);
        requests.push(user.items);
        return { result: { items: [] }, meta: { version: req.promptVersion } };
      },
      (version, result) => snapshots.push([version, structuredClone(result)]),
    );
  for (const bad of [{ answer: 0 }, { id: inputs[0].id }, { options: ['一', '一', '二'] }]) {
    await assert.rejects(run([...inputs.slice(0, -1), { ...inputs.at(-1), ...bad }]));
  }
  assert.equal(requests.length, 0);
  assert.equal(await run(inputs), true);
  assert.deepEqual(
    requests.map((x) => x.length),
    Array(8).fill(5),
  );
  assert.deepEqual(requests.slice(0, 4).flat(), inputs);
  assert.deepEqual(requests.slice(4).flat(), inputs);
  assert.equal(snapshots.map(([v]) => v).join(''), 'AAAABBBB');
  const a = snapshots[3][1],
    b = snapshots[7][1];
  assert.equal(a.inputHash, b.inputHash);
  assert.notEqual(a.promptHash, b.promptHash);
  assert.deepEqual(a.sampling, b.sampling);
  assert.deepEqual(
    b.batches.map((batch) => batch.offset),
    [0, 5, 10, 15],
  );
});

test('evaluation stops on the first failure, keeps partial data and omits raw errors', async () => {
  let calls = 0,
    saved;
  const ok = await evaluateBatches(
    inputs,
    async () => {
      if (++calls === 2) throw Object.assign(Error('private provider response'), { status: 429 });
      return { result: { items: [{ id: 'synthetic' }] }, meta: { version: 'A' } };
    },
    (version, run) => {
      saved = run;
    },
  );
  assert.equal(ok, false);
  assert.equal(calls, 2);
  assert.equal(saved.items.length, 1);
  assert.deepEqual(saved.batches.at(-1), { offset: 5, failed: 429 });
  assert.doesNotMatch(JSON.stringify(saved), /private provider response/);
});

test('evaluation CLI refuses to run without both credentials and explicit batch approval', () => {
  const offline = 'data:text/javascript,globalThis.fetch=()=>process.exit(88)';
  for (const [args, env] of [
    [[], { TYPEENGLISH_AI: 'enabled', DEEPSEEK_API_KEY: 'test-only' }],
    [['--approve-8-calls'], { TYPEENGLISH_AI: 'enabled' }],
  ]) {
    const result = spawnSync(process.execPath, ['--import', offline, 'eval/run.mjs', ...args], {
      encoding: 'utf8',
      env,
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /未执行/);
    assert.doesNotMatch(result.stdout + result.stderr, /test-only/);
  }
});

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { infer, parameters, sampling, settings } from '../shared/model.mjs';

const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Validate every batch before the first billable request. No default transport here.
export async function evaluateBatches(inputs, request, save) {
  if (
    !Array.isArray(inputs) ||
    inputs.length !== 20 ||
    new Set(inputs.map((i) => i.id)).size !== 20 ||
    inputs.some((i) => Object.keys(i).sort().join(',') !== 'id,options,sentence,target' || !Array.isArray(i.options))
  ) {
    throw Error('请核对 20 条固定评测输入和编号');
  }
  const jobs = [];
  for (const promptVersion of ['A', 'B']) {
    for (let offset = 0; offset < inputs.length; offset += 5) {
      const req = { kind: 'context', items: inputs.slice(offset, offset + 5), level: 'cet4', promptVersion };
      const { params } = parameters(req);
      jobs.push({ req, offset, promptHash: digest(params.messages[0].content) });
    }
  }
  const results = {};
  for (const { req, offset, promptHash } of jobs) {
    const version = req.promptVersion;
    const run = (results[version] ??= {
      startedAt: new Date().toISOString(),
      sampling,
      inputHash: digest(inputs),
      promptHash,
      items: [],
      batches: [],
    });
    try {
      const { result, meta } = await request(req);
      run.batches.push({ ...meta, offset });
      run.items.push(...result.items);
    } catch (e) {
      run.batches.push({ offset, failed: e.status || 'unknown' });
      save(version, run);
      return false;
    }
    save(version, run);
  }
  return true;
}

if (import.meta.main) {
  const config = settings(process.env);
  if (!process.argv.includes('--approve-8-calls') || !config) {
    console.log('未执行。需要本机配置与明确的 8 次调用授权。');
    process.exitCode = 1;
  } else {
    const inputs = JSON.parse(readFileSync(new URL('input.json', import.meta.url), 'utf8'));
    const folder = 'temp/eval-' + Date.now();
    mkdirSync(folder, { recursive: true });
    console.log(folder);
    const complete = await evaluateBatches(
      inputs,
      (req) => infer(config, req),
      (version, run) => writeFileSync(folder + '/' + version + '.json', JSON.stringify(run, null, 2)),
    );
    if (!complete) {
      console.error('调用失败，已停止，未自动重试。');
      process.exitCode = 1;
    }
  }
}

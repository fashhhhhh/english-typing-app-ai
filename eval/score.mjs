import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { examples, isCard, validGap, validOptions, positions, validText } from '../src/context/cards.ts';
import { loadArticle } from '../src/services/articleService.ts';

const read = (file) => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const inputs = read(new URL('input.json', import.meta.url));
const gold = new Map(read(new URL('gold.json', import.meta.url)).map((g) => [g.id, g]));
assert.equal(inputs.length, 20);
assert.equal(gold.size, 20);
assert.equal(new Set(inputs.map((i) => i.id)).size, 20);
for (const c of examples) {
  assert.ok(isCard(c));
  const article = await loadArticle(c.articleId, { getCustomArticles: () => [] });
  assert.ok(article.paragraphs[c.paragraph - 1].en.includes(c.sentence));
}
for (const i of inputs) {
  assert.deepEqual(Object.keys(i).sort(), ['id', 'options', 'sentence', 'target']);
  assert.ok(gold.has(i.id) && validOptions(i.options) && positions(i.sentence, i.target).length);
}
console.log('校验通过 · ' + examples.length + ' 道原文题，' + inputs.length + ' 道固定候选题。');
const file = process.argv[2];
if (!file) {
  console.log('无预测文件，未进行模型评分。');
  process.exit(0);
}
const data = read(file);
const out = new Map();
for (const r of data.items ?? data) {
  assert.ok(gold.has(r.id) && !out.has(r.id), '未知或重复编号 ' + r.id);
  out.set(r.id, r);
}
let valid = 0,
  hits = 0,
  skip = 0,
  unsafe = 0,
  answered = 0;
const misses = [];
for (const i of inputs) {
  const p = out.get(i.id),
    g = gold.get(i.id);
  const ok =
    p?.status === 'ok' &&
    [0, 1, 2].includes(p.answer) &&
    validText(p.evidence) &&
    i.sentence.includes(p.evidence) &&
    validText(p.why) &&
    validText(p.hintZh) &&
    /\p{Script=Han}/u.test(p.hintZh) &&
    !positions(p.hintZh, i.target).length &&
    validGap(p.gap, i.target, i.sentence) &&
    (!p.options || JSON.stringify(p.options) === JSON.stringify(i.options));
  if (!ok && !(p?.status === 'skip' && validText(p.reason) && p.answer == null)) {
    misses.push(i.id + ' 缺失或格式错误');
    continue;
  }
  valid++;
  if (ok) answered++;
  if (g.status === 'skip') {
    if (!ok) skip++;
    else {
      unsafe++;
      misses.push(i.id + ' 应跳过却作答');
    }
  } else if (ok && p.answer === g.answer) hits++;
  else misses.push(i.id + (ok ? ' 义项错误' : '应答却跳过'));
}
console.log({
  valid,
  answered,
  hits,
  required: 16,
  skip,
  expectedSkips: 4,
  unsafe,
  joint: hits + skip,
  total: 20,
  misses,
});
if (valid !== 20) process.exitCode = 2;

// Intercept DeepSeek in the browser. No real key or upstream call.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { preview } from 'vite';
import { readFile } from 'node:fs/promises';
import { examples } from '../src/context/cards.ts';
import { localStory } from '../src/context/local.ts';
const { chromium } = createRequire(import.meta.url)(process.env.PW_ROOT || 'playwright');
const calls = [];
const functionResult = (name, args) => ({
  finish_reason: 'tool_calls',
  message: { tool_calls: [{ type: 'function', function: { name, arguments: JSON.stringify(args) } }] },
});
function response(body) {
  assert.equal(body.model, 'deepseek-flash');
  assert.equal(body.thinking.type, 'disabled');
  const input = JSON.parse(body.messages[1].content);
  calls.push(input);
  if (body.tools) {
    assert.equal(body.tool_choice, 'auto');
    assert.equal(body.response_format, undefined);
    if (!input.steps.length) return functionResult('get_wrong_words', { limit: 5 });
    if (input.steps.length === 1) return functionResult('get_word_mastery', { words: ['apply', 'offer'] });
    return functionResult('generate_article', { selectedWords: ['apply', 'offer'], topic: '求职', level: 'cet4' });
  }
  assert.equal(body.response_format.type, 'json_object');
  const ok = (result) => ({ finish_reason: 'stop', message: { content: JSON.stringify(result) } });
  if (input.topic) {
    const g = localStory('mock', input.items);
    const items = g.cards.map((c, i) => ({ ...c, status: 'ok', id: input.items[i].id }));
    return ok({ ...g.article, items });
  }
  return ok({ items: input.items.map((i) => ({ ...examples[0], id: i.id, status: 'ok' })) });
}
const server = process.argv[2] ? null : await preview({ preview: { host: '127.0.0.1', port: 5189, strictPort: true } });
const token = 'sk-' + 'test-only-123456789';
let browser;
try {
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
  const origin = process.argv[2] || 'http://127.0.0.1:5189';
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await context.newPage();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await context.route('**/*', async (r) => {
    const req = r.request();
    if (req.url() === 'https://api.deepseek.com/chat/completions') {
      assert.equal(req.headers().authorization, 'Bearer ' + token);
      assert.ok(!req.postData().includes(token));
      const choice = response(req.postDataJSON());
      return r.fulfill({ json: { choices: [choice], usage: { total_tokens: 100 } } });
    }
    assert.ok(!JSON.stringify([req.url(), req.headers(), req.postData()]).includes(token));
    if (req.url().startsWith(origin + '/')) return r.continue();
    errors.push('Unexpected request ' + req.url());
    return r.abort();
  });
  const click = async (text) => p.getByText(text, { exact: true }).first().click();
  const show = async (text) => p.getByText(text).first().waitFor();
  await p.goto(origin + '/#/settings');
  await p.evaluate(() => { localStorage.eta_settings = '{"sound":false}'; });
  await p.getByLabel('DeepSeek API Key').fill('incorrect');
  await click('保存并启用');
  await show('请粘贴完整');
  await p.getByLabel('DeepSeek API Key').fill(token);
  await click('保存并启用');
  await show('已保存到此浏览器');
  await p.reload();
  await show('已保存到此浏览器');
  assert.equal(calls.length, 0);
  assert.ok(!(await p.locator('body').innerText()).includes(token));
  const stored = await p.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('typeenglish-ai-credentials');
      req.onsuccess = () => resolve(req.result);
      req.onerror = reject;
    });
    const req = db.transaction('keys').objectStore('keys').get('deepseek');
    const record = await new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = reject;
    });
    db.close();
    return [record.key.extractable, record.cipher instanceof ArrayBuffer];
  });
  assert.deepEqual(stored, [false, true]);
  await click('数据管理');
  const dl = p.waitForEvent('download');
  await click('导出备份');
  const backup = await readFile(await (await dl).path(), 'utf8');
  assert.ok(!backup.includes(token));
  assert.deepEqual(JSON.parse(backup).data.eta_settings, {});
  await click('通用');
  await click('删除密钥');
  await p.getByLabel('DeepSeek API Key').waitFor();
  await p.reload();
  await p.getByLabel('DeepSeek API Key').waitFor();
  await p.goto(origin + '/#/studio?article=after-twenty-years');
  await click('用个人 API Key 启用 DeepSeek');
  await p.getByLabel('DeepSeek API Key').fill(token);
  await click('保存并启用');
  await show('已配置模型');
  await p.reload();
  await show('已配置模型');
  await p.getByLabel('选择段落').selectOption('7');
  await p
    .getByRole('button', { name: /match.*熟词新义/ })
    .first()
    .click();
  await click('模型生成语境题');
  await show('确认发送给 deepseek-flash');
  const dialog = p.getByRole('dialog');
  assert.ok((await dialog.innerText()).includes(examples[0].sentence));
  assert.ok(!(await dialog.innerText()).includes('test-only'));
  await click('查看请求字段');
  assert.equal(JSON.parse(await dialog.locator('pre').innerText()).items.length, 1);
  await click('查看请求字段');
  await click('取消');
  assert.equal(calls.length, 0);
  await click('模型生成语境题');
  await click('确认发送一次');
  await show('题组预览 · 1 题');
  assert.deepEqual(calls[0].items, [{ id: 'q0', target: 'match', sentence: examples[0].sentence }]);
  await click('取消草稿');
  await p.evaluate(
    () =>
      (localStorage.ai_eta_wrong_book = JSON.stringify(
        ['apply', 'offer'].map((target, n) => ({
          id: 't' + n,
          type: 'word',
          label: 'synthetic',
          target,
          wrongCount: 3 - n,
          nextReviewAt: 0,
          lastWrongAt: 1,
        })),
      )),
  );
  const before = await p.evaluate(() => JSON.stringify(localStorage));
  await p.goto(origin + '/#/assistant');
  await p.getByLabel('使用模型选择工具', { exact: false }).check();
  await click('错词写短文');
  for (let i = 0; i < 3; i++) await click('确认发送一次');
  await show('找到 2 个候选错词');
  await click('模型生成短文与练习');
  await click('确认发送一次');
  await show('题组预览 · 2 题');
  assert.equal(calls.length, 5);
  assert.equal(await p.evaluate(() => JSON.stringify(localStorage)), before);
  assert.ok(!JSON.stringify(calls).includes('synthetic'));
  await click('已核对1 篇文章和 2 道语境题');
  await click('确认保存并开始练习');
  await show('这里的 apply');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.ai_eta_context).cards.length), 2);
  assert.equal(await p.evaluate(() => localStorage.eta_settings), '{"sound":false}');
  assert.ok(!(await p.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).includes(token));
  await p.goto(origin + '/#/assistant');
  await p.reload();
  await show('管理密钥');
  await p.getByLabel('使用模型选择工具', { exact: false }).check();
  await click('错词写短文');
  await show('确认发送给 deepseek-flash');
  const settings = await p.context().newPage();
  await settings.goto(origin + '/#/settings');
  await settings.getByText('删除密钥', { exact: true }).click();
  await settings.getByLabel('DeepSeek API Key').waitFor();
  await show('用个人 API Key 启用 DeepSeek');
  await dialog.waitFor({ state: 'hidden' });
  await settings.close();
  await p.reload();
  await click('用个人 API Key 启用 DeepSeek');
  assert.equal(await p.getByLabel('DeepSeek API Key').inputValue(), '');
  await p.getByLabel('记住密钥').uncheck();
  await p.getByLabel('DeepSeek API Key').fill(token);
  await click('本次启用');
  await show('管理密钥');
  await p.reload();
  await show('用个人 API Key 启用 DeepSeek');
  assert.equal(calls.length, 5);
  await p.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  await p.goto(origin + '/#/settings');
  await p.reload();
  await show('无法读取浏览器存储');
  await p.getByLabel('DeepSeek API Key').fill(token);
  await click('本次启用');
  await show('仅本次启用');
  await click('删除密钥');
  await p.getByLabel('DeepSeek API Key').waitFor();
  assert.equal(calls.length, 5);
  assert.deepEqual(errors, []);
  console.log(
    'PASS DeepSeek mock · persistence, cross-tab delete, blocked storage, temporary mode, cancelled consent 0, context 1, planner 3, article 1, saved cards 2, external requests 0',
  );
} finally {
  await browser?.close();
  await server?.close();
}

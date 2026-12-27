// Measure the local UI with a new, network-disabled browser context at each width.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.PW_ROOT || 'playwright');
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
const base = pathToFileURL('dist-desktop/index.html').href;
const out = 'temp/ui-verified/';
mkdirSync(out, { recursive: true });
const report = { date: new Date().toISOString(), browser: browser.version(), entry: 'offline', runs: [] };
try {
  for (const [width, height, colorScheme] of [
    [1366, 840, 'light'],
    [375, 750, 'dark'],
    [320, 640, 'light'],
    [820, 1024, 'light'],
  ]) {
    const mobile = width < 1024;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      colorScheme,
      offline: true,
    });
    const p = await context.newPage();
    p.setDefaultTimeout(6000);
    const run = { width, height, colorScheme, screens: [] };
    const failures = [];
    p.on('pageerror', (e) => failures.push(e.message));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) failures.push(r.url());
    });
    const go = async (route) => p.goto(base + '#/' + route);
    const click = async (name) => p.getByText(name, { exact: true }).first().click();
    const snapshot = async (name, selector = 'main') => {
      await p.locator(selector).first().waitFor();
      await p.evaluate(() => document.fonts.ready);
      const size = await p.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        height: document.documentElement.scrollHeight,
      }));
      assert.ok(size.width <= width, name + ' overflow ' + size.width + ' on ' + width);
      run.screens.push({ name, ...size });
      if (width === 375 || width === 1366) {
        await p.evaluate(() => window.scrollTo(0, 0));
        const area = name === 'compact' ? { clip: { x: 0, y: 0, width, height: 315 } } : { fullPage: true };
        await p.screenshot({ path: out + width + '-' + name + '.png', ...area, animations: 'disabled' });
      }
    };
    await go('practice');
    await snapshot('home', '[data-testid=word-display]');
    if (mobile) {
      await p.locator('[data-testid=word-display]').tap();
      await p.evaluate(() => {
        Object.defineProperty(visualViewport, 'height', { configurable: true, value: 315 });
        visualViewport.dispatchEvent(new Event('resize'));
      });
      await snapshot('compact', '[data-keyboard-open=true]');
      await p.getByLabel('收起键盘').click();
      await p.evaluate(() => {
        delete visualViewport.height;
        visualViewport.dispatchEvent(new Event('resize'));
      });
    }
    await p.getByRole('button', { name: '练习设置', exact: true }).click();
    await p.getByLabel('每组词数').fill('7');
    await p.getByRole('switch', { name: '按键音效' }).click();
    await click('完成');
    await p.getByText('1 / 7', { exact: true }).waitFor();
    await click('默写');
    await click('查看答案');
    await click('跟打');
    const word = await p.locator('[data-testid=word-display]').textContent();
    await p.keyboard.type(word);
    // Revealing the first answer schedules one delayed retry.
    await p.getByText('2 / 8', { exact: true }).waitFor();
    await p.keyboard.press('Escape');
    await click('继续练习');
    if (width < 768) {
      await p.getByLabel('打开菜单').click();
      await p.getByRole('dialog').getByLabel('文章练习').click();
      await p.getByRole('dialog').waitFor({ state: 'hidden' });
      await p.getByLabel('打开学习助手').click();
      await p.getByLabel('学习需求').waitFor();
      await go('practice');
    } else {
      await p.getByLabel('隐藏侧栏').click();
      await p.getByLabel('展开侧栏').click();
    }
    await p.getByLabel('更多练习').getByText('语境练习', { exact: true }).click();
    await snapshot('context', '.study-choice');
    await go('assistant');
    await snapshot('assistant', 'textarea');
    await click('指定词组题');
    const generate = p.getByText('本地组题 · 2 题', { exact: true });
    await generate.waitFor();
    await p.evaluate(() => window.scrollTo(0, 0));
    const box = await generate.boundingBox();
    assert.ok(box);
    run.button = {
      y: Math.round(box.y),
      height: Math.round(box.height),
      fullyVisible: box.y >= 0 && box.y + box.height <= height,
    };
    assert.ok(run.button.fullyVisible, 'The full two-word practice action must fit the first viewport');
    await snapshot('selected');
    await go('studio');
    await snapshot('studio', 'input[aria-label="添加目标词"]');
    await click('使用求职示例词');
    await click('本地求职短文');
    await snapshot('preview', '.preview-question');
    assert.equal(await p.locator('.preview-question').count(), 5);
    assert.equal(await p.locator('.preview-question[open]').count(), 0);
    assert.ok((await p.locator('.story-text mark').count()) >= 5);
    await click('中英对照');
    await p.locator('.story-text p:not([lang])').first().waitFor();
    await click('编辑正文');
    await p.getByLabel('英文第 1 段').waitFor();
    await click('预览正文');
    await p.locator('.preview-question summary').first().click();
    const correct = p.getByLabel('正确词义').first();
    await correct.fill('');
    assert.ok(await p.getByText('已核对1 篇文章和 5 道语境题').isDisabled());
    await correct.fill('申请');
    assert.ok(await correct.isVisible());
    await click('取消草稿');
    assert.equal(await p.evaluate(() => localStorage.getItem('ai_eta_custom_articles')), null);
    await go('articles');
    await snapshot('articles', 'article');
    const field = p.getByLabel('搜索文章');
    for (const term of ['二十年', 'twenty YEARS', 'O. Henry']) {
      await field.fill(term);
      assert.equal(await p.locator('article').count(), 1);
    }
    await click('初级');
    await click('显示全部文章');
    assert.equal(await p.locator('article').count(), 3);
    await go('articles/after-twenty-years');
    await snapshot('article', '.article-session');
    await go('articles');
    await p.locator('a[href="#/context/after-twenty-years"]').click();
    await p.locator('.study-choice').first().click();
    await snapshot('evidence', 'main [role=status]');
    await p.evaluate(() => {
      localStorage.ai_eta_wrong_book = JSON.stringify(
        ['apply', 'practice'].map((target, n) => ({
          id: 'synthetic' + n,
          type: 'word',
          target,
          label: n ? '练习' : '申请',
          wrongCount: 2 + n,
          lastWrongAt: 1,
          nextReviewAt: n ? Date.now() + 86400000 : 0,
        })),
      );
    });
    await go('wrongbook');
    await p.getByText(/分钟后可做新句复习/).waitFor();
    await snapshot('review', 'main li');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.ai_eta_context).viewed), undefined);
    await click('已到期 1');
    assert.deepEqual(await p.locator('main li .font-mono').allTextContents(), ['apply']);
    await click('待到期 1');
    assert.deepEqual(await p.locator('main li .font-mono').allTextContents(), ['practice']);
    await go('stats');
    await snapshot('stats', 'main details');
    await go('settings');
    await snapshot('settings', '#deepseek-key');
    await click('练习偏好');
    await snapshot('preferences', 'main select');
    await click('数据管理');
    await snapshot('backup', 'main section');
    await go('corpus');
    await snapshot('corpus', 'main h1');
    assert.deepEqual(failures, []);
    report.runs.push(run);
    console.log(
      'PASS',
      width + 'x' + height,
      colorScheme,
      run.screens.length,
      'views, selected CTA',
      run.button,
      'preview height',
      run.screens.find((s) => s.name === 'preview').height,
    );
    await context.close();
  }
  writeFileSync(out + 'report.json', JSON.stringify(report, null, 2) + '\n');
} finally {
  await browser.close();
}

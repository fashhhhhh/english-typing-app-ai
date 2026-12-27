import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ArticleEngine } from '../src/engine/articleEngine.ts';
import { FollowEngine } from '../src/engine/followEngine.ts';
import { buildMixedQueue, getCorpusOverviews } from '../src/services/corpusService.ts';
import { loadArticle } from '../src/services/articleService.ts';

test('word retries and revisits do not inflate net typing speed', (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const engine = new FollowEngine([{ word: 'cat', label: '猫' }, { word: 'dog', label: '狗' }]);
  engine.input('c');
  engine.input('x');
  engine.clearWrongInput();
  for (const char of 'cat') engine.input(char);
  engine.skipWord('prev');
  for (const char of 'cat') engine.input(char);
  engine.input('d');
  now = 30_000;
  engine.pause();
  now = 45_000;
  assert.equal(engine.finish(), true);
  assert.equal(engine.finish(), false);
  const result = engine.getResult();
  assert.equal(result.stats.elapsedSec, 30);
  assert.equal(result.stats.correctChars, 4);
  assert.equal(result.stats.correctKeystrokes, 8);
  assert.deepEqual(result.answers, [{ target: 'cat', label: '猫', correct: false, outcome: 'wrong', review: false, tested: false, clue: undefined }]);
});

test('article progress follows the visible cursor after backspacing', () => {
  const engine = new ArticleEngine(['ab', 'cd']);
  engine.input('a');
  engine.backspace();
  engine.input('a');
  assert.equal(engine.input('b'), 'paragraph-complete');
  assert.equal(engine.getSnapshot().stats.progress, 50);
  assert.equal(engine.getSnapshot().stats.correctChars, 2);
  engine.input('c');
  assert.equal(engine.input('d'), 'article-complete');
  assert.equal(engine.getSnapshot().stats.correctChars, 4);
  assert.equal(engine.getSnapshot().stats.correctKeystrokes, 5);
});

test('word metadata matches bundled data and queue keeps due words without duplicates', async () => {
  const storage = {
    getProgress: () => [],
    getCustomCorpora: () => [{ id: 'mine', name: 'Mine', type: 'word', items: ['Cat|猫', 'dog|狗', 'DOG|狗', ''], createdAt: 1 }],
    getWrongBook: () => [{ target: 'cat', label: '猫', type: 'word', nextReviewAt: 0 }],
  };
  const overviews = getCorpusOverviews(storage);
  assert.equal(overviews.filter((entry) => !entry.custom).reduce((count, entry) => count + entry.count, 0), 27_679);
  for (const { levelId, count, sample } of overviews.filter((entry) => !entry.custom)) {
    const { default: rows } = await import(`../src/data/${levelId}-words.json`, { with: { type: 'json' } });
    assert.equal(rows.length, count);
    assert.deepEqual(rows.slice(0, 6).map(([word]) => word), sample);
  }
  const questions = await buildMixedQueue('word', 'custom-mine', storage, 4);
  assert.deepEqual(questions.map(({ target }) => target.toLowerCase()).sort(), ['cat', 'dog']);
  assert.equal(questions.find(({ target }) => target.toLowerCase() === 'cat').review, true);
});

test('custom article edits are visible when reopening the same ID', async () => {
  const article = {
    id: 'my-article', title: '初稿', titleEn: '', author: '', level: 'basic', intro: '',
    paragraphs: [{ en: 'Original text', zh: '' }], createdAt: 1,
  };
  let current = [article];
  const storage = { getCustomArticles: () => current };
  assert.equal((await loadArticle(article.id, storage)).paragraphs[0].en, 'Original text');
  current = [{ ...article, title: '修订稿', paragraphs: [{ en: 'Edited text', zh: '' }] }];
  assert.equal((await loadArticle(article.id, storage)).paragraphs[0].en, 'Edited text');
  current = [];
  assert.equal(await loadArticle(article.id, storage), null);
});

test('built-in article practice receives counts from the article index', async () => {
  const article = await loadArticle('the-lion-and-the-mouse', { getCustomArticles: () => [] });
  assert.equal(article.paragraphCount, article.paragraphs.length);
  assert.equal(article.wordCount, 147);
});

test('rounds prioritize earliest reviews and fresh words without mutating the source pool', async () => {
  const list = ['cat|动物', 'car|动物', 'hat', 'run', 'dog', 'cup', 'van', 'pen'];
  const storage = {
    getCustomCorpora: () => [{ id: 'demo', type: 'word', items: list }],
    getWrongBook: () => [],
    getProgress: () => [
      { target: 'run', due: 3 }, { target: 'cat', due: 1 }, { target: 'dog', due: 2 },
      { target: 'van', stage: 0 }, { target: 'hat', stage: 2, due: Date.now() + 86400000 },
    ],
  };
  const round = exclude => buildMixedQueue('word', 'custom-demo', storage, 4, exclude);
  const first = await round();
  assert.deepEqual(first.filter(q => q.review).map(q => q.target).sort(), ['cat', 'dog']);
  assert.equal(first.find(q => q.target === 'cat').clue, '末字母 t');
  const next = await round(new Set(first.map(q => q.target)));
  assert.equal(next.length, 4);
  assert.equal(new Set([...first, ...next].map(q => q.target)).size, list.length);
  assert.deepEqual(next.filter(q => q.review).map(q => q.target), ['run']);
  list[1] = 'car|汽车';
  assert.equal((await round()).find(q => q.target === 'cat').clue, undefined);
});

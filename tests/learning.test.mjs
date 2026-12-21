import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FollowEngine, isWordDraft, letterVisible } from '../src/engine/followEngine.ts';
import { ArticleEngine, isArticleDraft } from '../src/engine/articleEngine.ts';
import { summarizeAnswers, applyReview } from '../src/engine/review.ts';
import { buildMixedQueue, coverage, clueMap, getWordsByLevel } from '../src/services/corpusService.ts';
import { loadArticle } from '../src/services/articleService.ts';

const access = { word: 'access', label: '获取', review: true };
const type = (engine, text, mode = 'dictation') => {
  for (const ch of text) engine.input(ch, mode);
};

test('showing an answer costs independent credit and immediate retest cannot erase it', () => {
  const engine = new FollowEngine([access]);
  engine.reveal('dictation');
  type(engine, 'access');
  const { answers, stats } = engine.getResult();
  assert.equal(stats.accuracy, 100);
  assert.equal(answers[0].outcome, 'revealed');
  assert.deepEqual(summarizeAnswers(answers), { total: 1, tested: 1, independent: 0, reviewed: 1, recalled: 0 });
  const first = applyReview([], [], 'word', answers, 1000, () => 'id');
  const quiz = new FollowEngine([access]);
  type(quiz, 'access', 'listen');
  assert.equal(quiz.getResult().answers[0].outcome, 'independent');
  const next = applyReview(first.book, first.progress, 'word', quiz.getResult().answers, 1010, () => 'new');
  assert.deepEqual(next, first);
  assert.equal(next.book[0].nextReviewAt, 601000);
});

test('help from switching modes is sticky, a partial word never counts as completed', () => {
  for (const mode of ['follow','gap','initial']) {
    const engine = new FollowEngine([access, {word:'second',label:''}]);
    type(engine,'ac',mode);
    type(engine,'cess');
    type(engine,'sec');
    engine.finish();
    const result = engine.getResult();
    assert.equal(result.answers.length, 1);
    assert.equal(result.answers[0].outcome, 'guided');
    assert.equal(result.reachedEnd, false);
    assert.equal(summarizeAnswers(result.answers).independent, 0);
  }
  const e = new FollowEngine([access]);
  e.input('a');
  e.finish();
  assert.deepEqual(e.getResult().answers, []);
});

test('letter hints mask only unrevealed characters, including short and hyphenated words', () => {
  const mask = mode => [...'make-up'].map((c,i) => letterVisible(mode,i,c) ? c : '_').join('');
  assert.equal(mask('dictation'), '____-__');
  assert.equal(mask('listen'), '____-__');
  assert.equal(mask('initial'), 'm___-__');
  assert.equal(mask('gap'), 'm_k_-_p');
  assert.equal(mask('follow'), 'make-up');
});

test('local correction preserves the prefix and still records mistakes and skips', () => {
  const e = new FollowEngine([access, {word:'hello',label:''}]);
  e.input('a', 'follow', 'letter');
  e.input('x', 'follow', 'letter');
  assert.deepEqual(e.getSnapshot().mistake, { typed:'x', expected:'c', index:1 });
  e.clearWrongInput();
  assert.equal(e.getSnapshot().cursor, 1);
  type(e,'ccess','follow');
  e.skipWord('next', 'dictation');
  assert.equal(e.isFinished(), true);
  assert.deepEqual(e.getResult().answers.map(a => a.outcome), ['wrong','skipped']);
});

test('one delayed retry per word does not double count words or hide errors', () => {
  const e = new FollowEngine([access, ...['one','two','three','four'].map(word => ({word,label:word}))]);
  e.skipWord('next','dictation');
  type(e,'onetwothree');
  assert.equal(e.getSnapshot().retry, true);
  assert.equal(e.getSnapshot().word, 'access');
  type(e,'accessfour');
  const result = e.getResult();
  assert.equal(result.answers.length, 5);
  assert.equal(result.answers[0].correct,false);
  assert.equal(summarizeAnswers(result.answers).independent, 4);
  assert.equal(result.reachedEnd, true);
});

test('word and article drafts preserve counters, mistakes and cursor, excluding time away', (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const e = new FollowEngine([access, {word:'fox',label:''}]);
  e.reveal('dictation');
  type(e,'accessfo');
  const article = new ArticleEngine(['ab','cd']);
  type(article,'abc');
  now = 4000;
  const draft = JSON.parse(JSON.stringify(e.getDraft('dictation', true, false)));
  const passage = JSON.parse(JSON.stringify(article.getDraft()));
  assert.ok(isWordDraft(draft));
  assert.ok(isArticleDraft(passage));
  assert.equal(isWordDraft({...draft, cursor:900}),false);
  assert.equal(isArticleDraft({...passage, elapsed:-1}),false);
  now = 604000;
  const restored = new FollowEngine([], draft);
  const restoredArticle = new ArticleEngine(['ab','cd'], passage);
  assert.equal(restored.getSnapshot().cursor,2);
  assert.equal(restored.getSnapshot().word,'fox');
  assert.equal(restoredArticle.getSnapshot().cursor,1);
  assert.equal(restoredArticle.getSnapshot().paragraphIndex,1);
  now += 1000;
  for (const engine of [restored, restoredArticle]) {
    assert.equal(engine.isPaused(),true);
    assert.equal(engine.getSnapshot().stats.elapsedSec,4);
    engine.resume();
  }
  now += 1000;
  type(restored,'x');
  type(restoredArticle,'d');
  assert.equal(restored.getResult().answers[0].outcome,'revealed');
  assert.equal(restored.getResult().stats.elapsedSec,5);
  assert.equal(restored.getResult().stats.correctChars,9);
  assert.equal(restoredArticle.getSnapshot().stats.correctChars,4);
  assert.equal(restoredArticle.getSnapshot().stats.elapsedSec,5);
});

test('all three built-in articles are completable on a standard ASCII keyboard', async () => {
  for(const id of ['the-lion-and-the-mouse','after-twenty-years','walden-simplicity']) {
    const article = await loadArticle(id,{getCustomArticles:()=>[]});
    const paragraphs = article.paragraphs.map(p => p.en);
    const engine = new ArticleEngine(paragraphs);
    const ascii = paragraphs.join('').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/—/g,'-');
    assert.match(ascii, /^[ -~]+$/);
    type(engine, ascii);
    assert.equal(engine.isFinished(),true);
    assert.equal(engine.getSnapshot().stats.accuracy,100);
    assert.equal(engine.getSnapshot().stats.progress,100);
  }
});

test('custom sources stay isolated, next batches use remaining due and unseen words first', async () => {
  const list = Array.from({length:44},(_,i)=>'term'+i);
  const storage = {
    getCustomCorpora:()=>[
      {id:'list', type:'word',items:list},
      {id:'other',type:'word',items:['uniqueTestWord|独立']},
    ],
    getProgress:()=>list.slice(0,24).map((target,i)=>({target,stage:i<20?0:3,due:i<20?0:undefined})),
    getWrongBook:()=>[{target:'unrelated',type:'word',nextReviewAt:0}],
  };
  const a = await buildMixedQueue('word','custom-list',storage,20);
  const b = await buildMixedQueue('word','custom-list',storage,20,new Set(a.map(q=>q.target)));
  assert.equal(a.filter(q=>q.review).length,10);
  assert.equal(b.filter(q=>q.review).length,10);
  assert.equal(new Set([...a,...b].map(q=>q.target)).size,40);
  assert.ok([...a,...b].every(q=>list.includes(q.target) && !list.slice(20,24).includes(q.target)));
  const c = await buildMixedQueue('word','custom-other',storage,20);
  assert.deepEqual(c.map(q=>q.target), ['uniqueTestWord']);
  const pool = await getWordsByLevel('cet4',storage);
  assert.equal(pool.length,4541);
  assert.match(clueMap(pool).get('impact'), /冲击/);
  assert.match(clueMap(pool).get('effect'), /结果/);
  assert.equal(clueMap([['cat','动物'],['cat','动物']]).size,0);
  assert.equal(clueMap([['cat','动物'],['car','动物']]).get('cat'), '末字母 t');
  assert.deepEqual(coverage(await getWordsByLevel('custom-list',storage),storage.getProgress()),{
    total:44, seen:24, learning:20, mastered:4, due:20,
  });
});

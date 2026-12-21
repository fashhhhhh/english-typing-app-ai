import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocalStorageProvider } from '../src/storage/localProvider.ts';

const entry = { id: 'old', mode: 'sentence', sourceName: '旧练习', level: 'basic', wpm: 20, accuracy: 90, durationSec: 12, errorChars: {}, createdAt: 1 };
const backup = (data) => JSON.stringify({ app: 'typeenglish', version: 1, data });

function fixture(initial = {}) {
  const items = new Map(Object.entries(initial).map(([key, value]) => ['ai_' + key, JSON.stringify(value)]));
  const writes = [];
  const storage = {
    denied: null,
    getItem: (key) => items.get(key) ?? null,
    setItem(key, value) {
      if (key === this.denied) throw new Error('Quota exceeded');
      writes.push(key);
      items.set(key, value);
    },
    removeItem: (key) => items.delete(key),
  };
  globalThis.window = Object.assign(new EventTarget(), { localStorage: storage });
  return { provider: new LocalStorageProvider(), storage, writes };
}

test('legacy backups keep sentence records and fill missing settings', () => {
  const { provider } = fixture();
  assert.equal(provider.restoreBackup(backup({ eta_history: [entry], eta_settings: { sound: false } })).ok, true);
  assert.deepEqual(provider.getHistory(), [entry]);
  assert.equal(provider.getSettings().sound, false);
  assert.equal(provider.getSettings().chapterSize, 20);
});

test('backup validation checks all groups before writing any data', () => {
  const { provider, writes } = fixture({ eta_history: [entry] });
  const imported = provider.restoreBackup(backup({ eta_history: [], eta_wrong_book: { invalid: true } }));
  assert.equal(imported.ok, false);
  assert.deepEqual(writes, []);
  assert.deepEqual(provider.getHistory(), [entry]);
  assert.equal(provider.restoreBackup(backup({ eta_settings: { chapterSize: 0 } })).ok, false);
  assert.equal(provider.restoreBackup('{').ok, false);
});

test('backup rolls back earlier changes if storage rejects a later write', () => {
  const { provider, storage, writes } = fixture({ eta_history: [entry] });
  storage.denied = 'ai_eta_settings';
  const imported = provider.restoreBackup(backup({ eta_history: [], eta_settings: { chapterSize: 40 } }));
  assert.equal(imported.ok, false);
  assert.deepEqual(writes, ['ai_eta_history', 'ai_eta_history']);
  assert.deepEqual(provider.getHistory(), [entry]);
  assert.equal(provider.getSettings().chapterSize, 20);
});

test('practice saves wrong words once per normalized target and handles repeated results', () => {
  const { provider, writes } = fixture();
  const result = { ...entry, id: 'word-a', mode: 'word', createdAt: 86_400_000 };
  const answers = [{ target: 'Tree', label: '树', correct: true }, { target: 'tree', label: '树', correct: false }];
  assert.equal(provider.addRecord(result, answers), true);
  assert.equal(provider.addRecord(result, answers), true);
  assert.equal(provider.getHistory().length, 1);
  assert.deepEqual(writes.sort(), ['ai_eta_history', 'ai_eta_word_progress', 'ai_eta_wrong_book']);
  const [word] = provider.getWrongBook();
  assert.equal(word.wrongCount, 1);
  assert.equal(word.nextReviewAt, result.createdAt + 600_000);
  assert.equal(provider.addRecord({ ...result, id: 'word-b' }, [{ target: 'TREE', label: '树', correct: true }]), true);
  assert.deepEqual(provider.getWrongBook(), [word]);
  const quiz = (createdAt, id) => provider.addRecord({ ...result, id, createdAt },
    [{ target: 'TREE', label: '树', correct: true, outcome: 'independent', tested: true, review: true }]);
  const now = word.nextReviewAt;
  quiz(now, 'word-c');
  assert.equal(provider.getWrongBook()[0].nextReviewAt, now + 86_400_000);
  quiz(now + 5, 'word-d');
  assert.equal(provider.getProgress()[0].stage, 1);
  quiz(now + 86_400_000, 'word-e');
  assert.equal(provider.getWrongBook()[0].nextReviewAt, now + 4 * 86_400_000);
  quiz(now + 4 * 86_400_000, 'word-f');
  assert.deepEqual(provider.getWrongBook(), []);
  assert.equal(provider.getProgress()[0].stage, 3);
});

test('a failed result never leaves a partial wrong-book update', () => {
  const word = { id: 'tree', type: 'word', target: 'tree', label: '树', wrongCount: 1, lastWrongAt: 1, nextReviewAt: 2 };
  const { provider, storage } = fixture({ eta_wrong_book: [word] });
  storage.denied = 'ai_eta_history';
  const result = { ...entry, id: 'failed', mode: 'word' };
  assert.equal(provider.addRecord(result, [{ target: 'tree', label: '树', correct: true }]), false);
  assert.deepEqual(provider.getHistory(), []);
  assert.deepEqual(provider.getWrongBook(), [word]);
  assert.equal(storage.getItem('ai_eta_word_progress'), null);
});

test('a quota error on progress rolls back the batch including history', () => {
  const { provider, storage } = fixture();
  storage.denied = 'ai_eta_word_progress';
  const answer = { target: 'leaf', label: '叶', correct: false, outcome: 'revealed' };
  assert.equal(provider.addRecord({ ...entry, mode: 'word' }, [answer]), false);
  assert.deepEqual(provider.getHistory(), []);
  assert.deepEqual(provider.getWrongBook(), []);
  assert.deepEqual(provider.getProgress(), []);
});

test('no silent loss beyond 300 items, 500 sessions or 50 articles', () => {
  const { provider } = fixture({
    eta_history: Array.from({ length: 500 }, (_, i) => ({ ...entry, id: String(i) })),
  });
  const answers = Array.from({ length: 301 }, (_, i) => ({ target: 'word' + i, label: '例', correct: false }));
  assert.equal(provider.addRecord({ ...entry, mode: 'word' }, answers), true);
  assert.equal(provider.getHistory().length, 501);
  assert.equal(provider.getWrongBook().length, 301);
  assert.equal(provider.getProgress().length, 301);
  for (let i = 0; i < 51; i++) {
    provider.saveCustomArticle({ id: String(i), title: 'test', titleEn: '', author: '', intro: '', level: 'basic',
      createdAt: i, paragraphs: [{ en: 'Hi', zh: '' }] });
  }
  assert.equal(provider.getCustomArticles().length, 51);
});

test('mastery, mode and summary round-trip and invalid imports leave data unchanged', () => {
  const { provider } = fixture();
  const record = { ...entry, mode: 'word', wordStats: { total: 1, tested: 1, independent: 1, reviewed: 0, recalled: 0 } };
  provider.addRecord(record, [{ target: 'tree', label: '树', correct: true, outcome: 'independent' }]);
  provider.saveSettings({ ...provider.getSettings(), defaultMode: 'listen', phonetics: 'both', correction: 'letter' });
  const content = provider.exportBackup();
  const { provider: copy } = fixture();
  assert.equal(copy.restoreBackup(content).ok, true);
  assert.equal(copy.getProgress()[0].stage, 1);
  assert.deepEqual(copy.getHistory()[0].wordStats, record.wordStats);
  assert.equal(copy.getSettings().defaultMode, 'listen');
  assert.equal(copy.getSettings().correction, 'letter');
  assert.equal(copy.restoreBackup(backup({ eta_history: [], eta_word_progress: [{ stage: 7 }] })).ok, false);
  assert.equal(copy.getHistory().length, 1);
  assert.equal(copy.restoreBackup(backup({ eta_history: [{...record, wordStats: {...record.wordStats, tested: 0}}]})).ok, false);
  assert.equal(copy.restoreBackup(backup({ eta_wrong_book: [] })).ok, true);
  assert.equal(copy.getProgress().length, 0);
});

test('AI imports and restores never read or overwrite the regular edition', () => {
  const { provider, storage } = fixture();
  const regular = JSON.stringify([entry]);
  storage.setItem('eta_history', regular);
  assert.deepEqual(provider.getHistory(), []);
  assert.equal(provider.restoreBackup(backup({ eta_history: [] })).ok, true);
  assert.equal(storage.getItem('eta_history'), regular);
  assert.equal(storage.getItem('ai_eta_history'), '[]');
});

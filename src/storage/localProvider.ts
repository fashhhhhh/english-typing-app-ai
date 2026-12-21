import { applyReview } from '../engine/review.ts';
import { emptyLearning, isLearning, type Learning } from '../context/review.ts';
import type { Card } from '../context/cards.ts';
import { emitSettingsChanged } from '../services/settingsBus.ts';
import { cleanSettings, isArticle, isCorpus, isObject, isPracticeRecord, isProgress, isSettings, isWrongItem } from './schema.ts';
import { clearDrafts, discardDraft } from './drafts.ts';
import { DEFAULT_SETTINGS } from './types.ts';
import type {
  AppSettings,
  CustomArticle,
  CustomCorpus,
  PracticeRecord,
  StorageProvider,
  WordAnswer,
  WordProgress,
  WrongItem,
} from './types.ts';

// Keep portable backup field names stable. Only physical storage keys get the AI namespace.
const storageKey = (key: string) => 'ai_' + key;
const KEYS = {
  history: 'eta_history',
  corpora: 'eta_custom_corpora',
  settings: 'eta_settings',
  wrongBook: 'eta_wrong_book',
  articles: 'eta_custom_articles',
  progress: 'eta_word_progress',
  learning: 'eta_context',
} as const;

function readJson(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(storageKey(key));
    return raw === null ? null : JSON.parse(raw);
  } catch {
    // 存储数据损坏时退回默认值，避免整站白屏
    return null;
  }
}

function readCollection<T>(key: string, check: (value: unknown) => value is T): T[] {
  const value = readJson(key);
  return Array.isArray(value) ? value.filter(check) : [];
}

function writeJson(key: string, value: unknown): boolean {
  const saved = writeBatch([[key, value]]) === 'saved';
  if (!saved) window.dispatchEvent(new Event('eta:storage-error'));
  return saved;
}

/** 先保存旧值并写入缩小的条目。后续写入失败时，撤回已完成的写入。 */
function writeBatch(entries: [string, unknown][]): 'saved' | 'failed' | 'rollback-failed' {
  const written: { key: string; original: string | null }[] = [];
  try {
    const changes = entries.map(([key, value]) => {
      const original = window.localStorage.getItem(storageKey(key));
      const serialized = JSON.stringify(value);
      return { key: storageKey(key), original, serialized, delta: serialized.length - (original?.length ?? 0) };
    }).sort((a, b) => a.delta - b.delta);
    for (const change of changes) {
      if (change.serialized === change.original) continue;
      window.localStorage.setItem(change.key, change.serialized);
      written.push(change);
    }
    return 'saved';
  } catch {
    let rolledBack = true;
    for (const { key, original } of written.reverse()) {
      try {
        if (original === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, original);
      } catch {
        rolledBack = false;
      }
    }
    return rolledBack ? 'failed' : 'rollback-failed';
  }
}

function collectionField(label: string, check: (value: unknown) => boolean) {
  return {
    label,
    valid: (value: unknown) => Array.isArray(value) && value.every(check),
    clean: (value: unknown) => Array.isArray(value) ? value.filter(check) : null,
  };
}

const backupFields = {
  [KEYS.history]: collectionField('练习记录', isPracticeRecord),
  [KEYS.corpora]: collectionField('自定义词库', isCorpus),
  [KEYS.settings]: { label: '应用设置', valid: isSettings, clean: cleanSettings },
  [KEYS.wrongBook]: collectionField('错词本', isWrongItem),
  [KEYS.articles]: collectionField('自定义文章', isArticle),
  [KEYS.progress]: collectionField('单词进度', isProgress),
  [KEYS.learning]: { label: '语境练习', valid: isLearning, clean: (v: unknown) => v },
};

export function genId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** localStorage 实现的存储 Provider */
export class LocalStorageProvider implements StorageProvider {
  private learningReadable() {
    try {
      const raw=window.localStorage.getItem(storageKey(KEYS.learning));
      return raw===null || isLearning(JSON.parse(raw));
    } catch { return false; }
  }

  getLearning(): Learning {
    const data = readJson(KEYS.learning);
    return isLearning(data) ? data : emptyLearning();
  }

  saveLearning(data: Learning, draft?: { key: string; value: unknown }) {
    if (!isLearning(data) || !this.learningReadable()) return false;
    const changes: [string, unknown][] = [[KEYS.learning, data]];
    if (draft) changes.push(['eta_draft_context:' + draft.key, draft.value]);
    return writeBatch(changes) === 'saved';
  }

  savePack(cards: Card[], article?: CustomArticle) {
    const data = this.getLearning();
    if (!cards.length || !this.learningReadable()) return false;
    const articles = this.getCustomArticles();
    const existing = article && articles.find(a => a.id === article.id);
    if (cards.some(c => data.cards.some(old => old.id === c.id))) {
      return cards.every(c => data.cards.some(old => JSON.stringify(c) === JSON.stringify(old))) &&
        (!article || JSON.stringify(article) === JSON.stringify(existing));
    }
    const changes: [string, unknown][] = [];
    if (article) {
      if (existing || !isArticle(article) || cards.some(c => c.articleId !== article.id ||
          !article.paragraphs[c.paragraph - 1]?.en.includes(c.sentence))) return false;
      changes.push([KEYS.articles, [article, ...articles]]);
    }
    data.cards.push(...cards);
    if (!isLearning(data)) return false;
    changes.push([KEYS.learning, data]);
    return writeBatch(changes) === 'saved';
  }

  clearLearning() {
    if (!writeJson(KEYS.learning, emptyLearning())) return false;
    clearDrafts('context:');
    return true;
  }

  getProgress(): WordProgress[] {
    const progress = readCollection(KEYS.progress, isProgress);
    const known = new Set(progress.map(p => p.target.toLowerCase()));
    // 旧备份能确认的词只有错词本中的词。
    for (const item of this.getWrongBook()) {
      if (item.type !== 'word' || known.has(item.target.toLowerCase())) continue;
      known.add(item.target.toLowerCase());
      progress.push({ target: item.target, stage: 0, updatedAt: item.lastWrongAt, due: item.nextReviewAt });
    }
    return progress;
  }

  getHistory(): PracticeRecord[] {
    return readCollection(KEYS.history, isPracticeRecord);
  }

  addRecord(record: PracticeRecord, answers: WordAnswer[] = []): boolean {
    const history = this.getHistory();
    if (history.some(({ id }) => id === record.id)) return true;
    const changes: [string, unknown][] = [[KEYS.history, [record, ...history]]];
    if (answers.length > 0) {
      const { book, progress } = applyReview(this.getWrongBook(), this.getProgress(), record.mode, answers, record.createdAt, genId);
      changes.push([KEYS.wrongBook, book], [KEYS.progress, progress]);
    }
    return writeBatch(changes) === 'saved';
  }

  clearHistory(): void {
    writeJson(KEYS.history, []);
  }

  getCustomCorpora(): CustomCorpus[] {
    return readCollection(KEYS.corpora, isCorpus);
  }

  saveCustomCorpus(corpus: CustomCorpus): boolean {
    const corpora = this.getCustomCorpora().filter((c) => c.id !== corpus.id);
    corpora.unshift(corpus);
    return writeJson(KEYS.corpora, corpora);
  }

  deleteCustomCorpus(id: string): void {
    if (writeJson(
      KEYS.corpora,
      this.getCustomCorpora().filter((c) => c.id !== id),
    )) {
      discardDraft('words:custom-' + id);
      discardDraft('words:review-custom-' + id);
    }
  }

  getWrongBook(): WrongItem[] {
    return readCollection(KEYS.wrongBook, isWrongItem);
  }

  clearWrongBook(): void {
    this.removeWrong(this.getWrongBook());
  }

  deleteWrongItem(id: string): void {
    this.removeWrong(this.getWrongBook().filter(w => w.id === id));
  }

  private removeWrong(removed: WrongItem[]) {
    const ids = new Set(removed.map(w => w.id));
    const targets = new Set(removed.filter(w => w.type === 'word').map(w => w.target.toLowerCase()));
    const progress = this.getProgress().map(p => targets.has(p.target.toLowerCase())
      ? { target: p.target, stage: 0, updatedAt: p.updatedAt } : p);
    if (writeBatch([[KEYS.wrongBook, this.getWrongBook().filter(w => !ids.has(w.id))], [KEYS.progress, progress]]) !== 'saved') {
      window.dispatchEvent(new Event('eta:storage-error'));
    } else {
      discardDraft('words:wrong');
      discardDraft('words:due');
    }
  }

  getCustomArticles(): CustomArticle[] {
    return readCollection(KEYS.articles, isArticle);
  }

  saveCustomArticle(article: CustomArticle): boolean {
    const articles = this.getCustomArticles().filter((a) => a.id !== article.id);
    articles.unshift(article);
    return writeJson(KEYS.articles, articles);
  }

  deleteCustomArticle(id: string): void {
    if (writeJson(
      KEYS.articles,
      this.getCustomArticles().filter((a) => a.id !== id),
    )) discardDraft('article:' + id);
  }

  exportBackup(): string {
    const data: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(backupFields)) {
      const value = readJson(key);
      data[key] = value === null ? (key === KEYS.settings ? {} : key === KEYS.learning ? emptyLearning() : []) : field.clean(value);
    }
    return JSON.stringify(
      {
        app: 'typeenglish',
        version: 2,
        exportedAt: new Date().toISOString(),
        data,
      },
      null,
      2,
    );
  }

  restoreBackup(raw: string): { ok: boolean; error?: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: '文件不是有效的 JSON' };
    }
    if (!isObject(parsed) || parsed.app !== 'typeenglish' || !isObject(parsed.data)) {
      return { ok: false, error: '不是 TypeEnglish 的备份文件' };
    }

    if (parsed.version !== undefined && parsed.version !== 1 && parsed.version !== 2) {
      return { ok: false, error: '暂不支持此备份版本' };
    }

    const changes: [string, unknown][] = [];
    for (const [key, field] of Object.entries(backupFields)) {
      const value = parsed.data[key];
      if (parsed.version === 2 && value == null) return { ok: false, error: '备份不完整，缺少' + field.label };
      if (value === null || value === undefined) continue;
      if (!field.valid(value)) return { ok: false, error: `备份中的${field.label}格式有误` };
      changes.push([key, field.clean(value)]);
    }
    if (changes.length === 0) return { ok: false, error: '备份中没有可恢复的数据' };
    if (parsed.data[KEYS.wrongBook] != null && parsed.data[KEYS.progress] == null) changes.push([KEYS.progress, []]);
    const status = writeBatch(changes);
    if (status === 'failed') return { ok: false, error: '本机存储无法写入，导入未生效' };
    if (status === 'rollback-failed') return { ok: false, error: '导入失败，浏览器未能完整恢复导入前的数据' };
    clearDrafts();
    emitSettingsChanged();
    return { ok: true };
  }

  getSettings(): AppSettings {
    // 与默认值合并，兼容旧版本缺少新字段的存档
    return { ...DEFAULT_SETTINGS, ...cleanSettings(readJson(KEYS.settings)) };
  }

  saveSettings(settings: AppSettings): boolean {
    if (!writeJson(KEYS.settings, settings)) return false;
    emitSettingsChanged();
    return true;
  }
}

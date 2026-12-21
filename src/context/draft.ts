import { cardIssue, isCard, normalize, positions, validText, type Card } from './cards.ts';
import type { CustomArticle, StorageProvider } from '../storage/types.ts';
import type { Anchor, Generated, Meta } from './contracts.ts';

export type RetryItem = Anchor & Pick<Card, 'id' | 'senseKey' | 'target'> & { sense?: string };

export interface Draft extends Generated {
  id: string;
  revision: number;
  targets: string[];
  meta?: Meta;
  newArticle: boolean;
  missing?: RetryItem[];
}
export function draft(id: string, result: Generated, targets: string[], newArticle = true, meta?: Meta): Draft {
  return { ...result, id, targets, revision: 1, newArticle, meta };
}
export function edit(d: Draft, patch: Partial<Generated>): Draft {
  return { ...d, ...patch, revision: d.revision + 1 };
}
export function coverage(d: Draft) {
  return d.targets.map((target) => ({
    target,
    paragraph: d.article?.paragraphs.findIndex((p) => positions(p.en, target).length > 0) ?? -1,
    question: d.cards.some((c) => normalize(c.target) === normalize(target)),
  }));
}
export function check(d: Draft) {
  if (!d.cards.length || d.cards.length > 5) return '请保留 1–5 道有效题。';
  if (
    d.newArticle &&
    (!d.article || !validText(d.article.title, 120) || d.article.paragraphs.some((p) => !validText(p.en, 30000)))
  )
    return '请填写标题与英文正文。';
  for (const card of d.cards) {
    const issue = cardIssue(card);
    if (issue || !isCard(card)) return card.target + ' · ' + (issue || '题目格式有误');
    if (
      d.article &&
      (card.articleId !== d.article.id || !d.article.paragraphs[card.paragraph - 1]?.en.includes(card.sentence))
    )
      return card.target + ' · 原文已变化，请重新定位并核对这道题。';
  }
  return '';
}
export const operation = (d: Draft) => d.id + '-v' + d.revision;
export function commit(storage: StorageProvider, d: Draft, approval: string) {
  if (approval !== operation(d)) return '预览已变更，请重新核对。';
  const issue = check(d);
  if (issue) return issue;
  const saved = storage.savePack(d.cards, d.newArticle ? d.article : undefined);
  return saved ? '' : '保存失败，原有数据未覆盖。请检查本机空间后重试。';
}
export function replaceCard(d: Draft, card: Card) {
  return edit(d, { cards: d.cards.map((c) => (c.id === card.id ? card : c)) });
}

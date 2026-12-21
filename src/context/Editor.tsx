import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpenCheck, Plus } from 'lucide-react';
import { useStorage } from '../storage/StorageContext';
import { genId } from '../storage/localProvider';
import { readDraft } from '../storage/drafts';
import type { ArticleData } from '../services/articleService';
import { cardIssue, sentences, sources, tokens, type Card } from './cards';
import { allCards } from './review';

export function ContextLinks({ id, follow }: { id: string; follow?: React.ReactNode }) {
  const storage = useStorage();
  const cards = useMemo(() => allCards(storage.getLearning()).filter((c) => c.articleId === id), [id, storage]);
  const groups = [...new Set(cards.map((c) => c.group).filter(Boolean))];
  const resume = readDraft('context:' + id, (v): v is object => !!v && typeof v === 'object');
  return (
    <div className="context-links mt-auto flex flex-wrap items-center gap-1 border-t border-ui-border pt-3">
      {follow}
      {cards.length > 0 && (
        <Link to={'/context/' + id} className="ui-control bg-ui-accent-soft text-ui-accent">
          <BookOpenCheck size={16} />
          {resume ? '继续语境练习' : '语境练习'} · {cards.length}
        </Link>
      )}
      <Link to={'/context/' + id + '?edit=1'} className="ui-control sm:ml-auto">
        <Plus size={15} />
        手动出题
      </Link>
      <Link to={'/studio?article=' + encodeURIComponent(id)} className="ui-control text-ui-accent">
        选段组题
      </Link>
      {cards.length > 0 && (
        <span className="source-label text-xs text-ui-muted">
          {[...new Set(cards.map((c) => sources[c.source]))].join(' · ')}
          {cards.some((c) => c.source !== 'builtin') && ' · 已保存'}
        </span>
      )}
      {groups.length > 0 && (
        <details className="basis-full text-sm text-ui-muted">
          <summary className="cursor-pointer py-2">已保存题组 · {groups.length}</summary>
          {groups.map((group, i) => (
            <Link className="ui-control text-ui-accent" key={group} to={'/context/' + id + '?group=' + group}>
              第 {i + 1} 组 · {cards.filter((c) => c.group === group).length} 题
            </Link>
          ))}
        </details>
      )}
    </div>
  );
}

export function Marked({ sentence, offset, target }: Pick<Card, 'sentence' | 'offset' | 'target'>) {
  return (
    <span lang="en">
      {sentence.slice(0, offset)}
      <mark className="rounded-md bg-ui-accent-soft px-1 font-semibold text-ui-accent">
        {sentence.slice(offset, offset + target.length)}
      </mark>
      {sentence.slice(offset + target.length)}
    </span>
  );
}

export function CardFields({ card, update }: { card: Card; update: (card: Card) => void }) {
  const field = (key: 'evidence' | 'why' | 'gap' | 'hintZh', label: string) => (
    <label>
      {label}
      <input
        className="study-input"
        maxLength={1200}
        value={card[key]}
        onChange={(e) => update({ ...card, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <div className="grid gap-3 text-sm">
      <p className="text-base">
        <Marked {...card} />
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {card.options.map((o, i) => (
          <label key={i}>
            {card.answer === i ? '正确词义' : '干扰项'}
            <input
              className="study-input"
              value={o}
              maxLength={100}
              onChange={(e) =>
                update({ ...card, options: card.options.map((old, j) => (i === j ? e.target.value : old)) })
              }
            />
          </label>
        ))}
      </div>
      {field('evidence', '原文证据')}
      {field('why', '判断依据 · 词性或搭配')}
      {field('gap', '换句拼写 · 用 ___ 留空，选填')}
      {card.gap && field('hintZh', '中文提示')}
      {cardIssue(card) && (
        <p role="status" className="text-ui-error">
          {cardIssue(card)}
        </p>
      )}
    </div>
  );
}

export function ManualEditor({ article }: { article: ArticleData }) {
  const storage = useStorage(),
    navigate = useNavigate();
  const [id] = useState(genId);
  const [paragraph, setParagraph] = useState(1);
  const [line, setLine] = useState(0);
  const [card, setCard] = useState<Card>();
  const [error, setError] = useState(false);
  const lines = sentences(article.paragraphs[paragraph - 1].en);
  const sentence = lines[line] ?? '';
  function save() {
    if (!card || cardIssue(card)) return;
    if (!storage.savePack([card])) return setError(true);
    navigate('/context/' + article.id + '?card=' + card.id, { replace: true });
  }
  return (
    <section className="ui-card grid gap-5 p-5">
      <h2 className="text-lg font-semibold">用原文出一道题</h2>
      <label>
        段落
        <select
          className="study-input"
          value={paragraph}
          onChange={(e) => {
            setParagraph(+e.target.value);
            setLine(0);
            setCard(undefined);
          }}
        >
          {article.paragraphs.map((p, i) => (
            <option key={i} value={i + 1}>
              第 {i + 1} 段 · {p.en.slice(0, 42)}
            </option>
          ))}
        </select>
      </label>
      <label>
        原句
        <select
          className="study-input"
          value={line}
          onChange={(e) => {
            setLine(+e.target.value);
            setCard(undefined);
          }}
        >
          {lines.map((s, i) => (
            <option key={i} value={i}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <div>
        <p>点选要练习的词</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {tokens(sentence).map(({ target, offset }) => (
            <button
              key={offset}
              className="ui-control ui-control-outline"
              aria-pressed={card?.offset === offset}
              onClick={() =>
                setCard({
                  id,
                  articleId: article.id,
                  paragraph,
                  sentence,
                  offset,
                  target,
                  senseKey: 'manual:' + id,
                  source: 'manual',
                  options: ['', '', ''],
                  answer: Math.floor(Math.random() * 3),
                  evidence: target,
                  why: '',
                  gap: '',
                  hintZh: '',
                  reviews: [],
                })
              }
            >
              {target}
            </button>
          ))}
        </div>
      </div>
      {card && <CardFields card={card} update={setCard} />}
      {error && <p role="alert">未保存，请检查存储空间后重试。</p>}
      <button className="ui-control ui-control-primary" onClick={save} disabled={!card || !!cardIssue(card)}>
        确认保存并练习
      </button>
    </section>
  );
}

import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ChevronDown, ChevronRight, RefreshCw, Trash2, PencilLine, BookOpen, Languages } from 'lucide-react';
import { CardFields } from './Editor';
import { check, commit, coverage, edit, operation, replaceCard, type Draft } from './draft';
import { positions, sources, cardIssue } from './cards';
import { remix } from './local';
import { locate } from './contracts';
import type { RetryItem } from './draft';
import { useStorage } from '../storage/StorageContext';
import { countWords } from '../services/articleService';
import { observe } from './report';

function HighlightedText({ text, targets }: { text: string; targets: string[] }) {
  const ranges = targets
    .flatMap((target) => positions(text, target).map((start) => ({ start, end: start + target.length })))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let offset = 0;
  const parts = [];
  for (const { start, end } of ranges) {
    if (start < offset) continue;
    parts.push(
      text.slice(offset, start),
      <mark className="rounded bg-ui-accent-soft px-0.5 font-semibold text-ui-accent" key={start}>
        {text.slice(start, end)}
      </mark>,
    );
    offset = end;
  }
  return (
    <p lang="en">
      {parts}
      {text.slice(offset)}
    </p>
  );
}

interface Props {
  value: Draft;
  change: (d: Draft) => void;
  cancel: () => void;
  retry?: (card: RetryItem) => void;
  busy: boolean;
  confirm?: (draft: Draft) => void;
  requestConfirmation?: (draft: Draft) => void;
}
export default function Preview({ value: d, change, cancel, retry, busy, confirm, requestConfirmation }: Props) {
  const storage = useStorage(),
    navigate = useNavigate();
  const [editingArticle, setEditingArticle] = useState(false);
  const [translations, setTranslations] = useState(false);
  const [approval, setApproval] = useState('');
  const [error, setError] = useState('');
  const locked = useRef(false);
  const current = operation(d);
  const ready = approval === current;
  const article = d.article;
  const update = (next: Draft) => {
    setApproval('');
    setError('');
    change(next);
  };
  const hits = coverage(d);
  const issue = check(d);
  const label = (d.newArticle ? '1 篇文章和 ' : '') + d.cards.length + ' 道语境题';
  function save() {
    if (locked.current || busy) return;
    const message = commit(storage, d, approval);
    if (message) {
      setError(message);
      return;
    }
    locked.current = true;
    observe(d.id, 'saved', d.cards.length);
    confirm?.(d);
    navigate('/context/' + d.cards[0].articleId + '?group=' + d.id, { replace: true });
  }
  return (
    <section className="ui-card preview-panel grid gap-4 p-4 sm:p-6" aria-label="题组预览">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">题组预览 · {d.cards.length} 题</h2>
        <button className="ui-control" onClick={cancel}>
          取消草稿
        </button>
      </div>
      {d.issues.length > 0 && (
        <p role="status" className="rounded-xl bg-ui-subtle p-3 text-sm leading-6">
          {d.issues.join('　')}
        </p>
      )}
      {d.meta && (
        <p className="text-xs text-ui-muted">
          {d.meta.model} · 提示词 {d.meta.version} · {d.meta.ms} ms · {d.meta.tokens ?? '未知'} tokens · 费用未知
        </p>
      )}
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        {retry &&
          d.missing?.map((item) => {
            const anchor = article ? locate(article, item.target) : item;
            return (
              anchor && (
                <button
                  key={item.id}
                  className="ui-control ui-control-outline"
                  onClick={() => retry({ ...item, ...anchor })}
                >
                  仅重试缺题 · {item.target}
                </button>
              )
            );
          })}
        {article && d.newArticle && (
          <>
            <label>
              文章标题
              <input
                className="study-input"
                value={article.title}
                maxLength={120}
                onChange={(e) => update(edit(d, { article: { ...article, title: e.target.value } }))}
              />
            </label>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              正文 {countWords(article.paragraphs.map((p) => p.en))} 词 · 覆盖{' '}
              {hits.filter((h) => h.paragraph >= 0).length}/{hits.length}
              {hits.map((h) => (
                <button
                  key={h.target}
                  disabled={h.paragraph < 0}
                  className="ui-control bg-ui-accent-soft text-ui-accent"
                  onClick={() => document.getElementById('line-' + h.paragraph)?.scrollIntoView({ block: 'center' })}
                >
                  {h.target} {h.paragraph < 0 ? '缺词' : !h.question ? '缺题' : '✓'}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <button className="ui-control ui-control-outline" onClick={() => setEditingArticle(!editingArticle)}>
                {editingArticle ? <BookOpen size={16} /> : <PencilLine size={16} />}
                {editingArticle ? '预览正文' : '编辑正文'}
              </button>
              {!editingArticle && article.paragraphs.some((p) => p.zh) && (
                <button
                  className="ui-control"
                  aria-pressed={translations}
                  onClick={() => setTranslations(!translations)}
                >
                  <Languages size={16} />
                  {translations ? '收起译文' : '中英对照'}
                </button>
              )}
            </div>
            <div className={editingArticle ? 'grid gap-3' : 'story-text'}>
              {article.paragraphs.map((p, i) => {
                if (!editingArticle)
                  return (
                    <div id={'line-' + i} className="scroll-mt-20" key={i}>
                      <HighlightedText text={p.en} targets={d.targets} />
                      {translations && <p className="text-sm leading-7 text-ui-muted">{p.zh}</p>}
                    </div>
                  );
                function revise(key: 'en' | 'zh', text: string) {
                  const paragraphs = article!.paragraphs.map((q, j) => (i === j ? { ...q, [key]: text } : q));
                  update(edit(d, { article: { ...article!, paragraphs } }));
                }
                return (
                  <div className="scroll-mt-20" key={i} id={'line-' + i}>
                    <textarea
                      aria-label={'英文第 ' + (i + 1) + ' 段'}
                      rows={Math.ceil(p.en.length / 60) + 1}
                      className="study-input"
                      value={p.en}
                      onChange={(e) => revise('en', e.target.value)}
                    />
                    <input
                      aria-label={'译文第 ' + (i + 1) + ' 段'}
                      className="study-input text-sm text-ui-muted"
                      value={p.zh}
                      onChange={(e) => revise('zh', e.target.value)}
                    />
                  </div>
                );
              })}
            </div>
          </>
        )}
        <p className="text-sm text-ui-muted">点击题目核对选项、修改例句或移除题目。</p>
        {d.cards.map((c, index) => {
          const currentText = article?.paragraphs[c.paragraph - 1]?.en;
          const stale = article && !currentText?.includes(c.sentence);
          return (
            <details key={c.id} className="preview-question" open={d.cards.length === 1}>
              <summary>
                <span className="question-index">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  <strong>{c.target}</strong>　{c.options[c.answer] || '待填词义'}
                  <span className="block mt-1 text-sm text-ui-muted" lang="en">
                    {c.gap || c.sentence}
                  </span>
                  {(stale || cardIssue(c)) && <span className="text-xs text-ui-error">需要修改</span>}
                </span>
                <ChevronDown size={17} aria-hidden className="shrink-0" />
              </summary>
              <div className="grid gap-3 border-t border-ui-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <b>
                    {c.target}{' '}
                    <small className="font-normal text-ui-muted">
                      {sources[c.source]} · 第 {c.paragraph} 段
                    </small>
                  </b>
                  <div className="flex flex-wrap">
                    <button className="ui-control" onClick={() => update(replaceCard(d, remix(c)))}>
                      <RefreshCw size={15} />
                      {c.reviews.length ? '换填空句' : '换序'}
                    </button>
                    {retry && (
                      <button
                        className="ui-control text-ui-accent"
                        onClick={() => retry({ ...c, sense: c.options[c.answer] })}
                      >
                        模型重出
                      </button>
                    )}
                    <button
                      className="ui-control text-ui-error"
                      aria-label={'移除 ' + c.target}
                      onClick={() => update(edit(d, { cards: d.cards.filter((v) => v.id !== c.id) }))}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
                {stale && (
                  <div className="text-sm text-ui-error">
                    原文已变化，请点击所在段落重新定位，再核对词义和证据。
                    {article.paragraphs.map((p, i) =>
                      positions(p.en, c.target).map((offset) => (
                        <button
                          key={i + '-' + offset}
                          className="ui-control ui-control-outline"
                          onClick={() =>
                            update(
                              replaceCard(d, {
                                ...c,
                                paragraph: i + 1,
                                sentence: p.en,
                                offset,
                                evidence: p.en.slice(offset, offset + c.target.length),
                                why: '',
                                reviews: [],
                              }),
                            )
                          }
                        >
                          第 {i + 1} 段 · 字符 {offset + 1}
                        </button>
                      )),
                    )}
                  </div>
                )}
                <CardFields card={c} update={(next) => update(replaceCard(d, next))} />
                <p className="text-xs text-ui-muted">另有 {c.reviews.length} 句未展示的复测题</p>
              </div>
            </details>
          );
        })}
        {issue && (
          <p role="alert" className="text-sm text-ui-error">
            {issue}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-ui-error">
            {error}
          </p>
        )}
        {ready ? (
          <div className="grid gap-2 rounded-xl bg-ui-accent-soft p-4">
            <p>
              将保存{label}到本机 · 第 {d.revision} 版
            </p>
            <button className="ui-control ui-control-primary" onClick={save}>
              <Check size={16} />
              确认保存并开始练习
            </button>
            <button className="ui-control" onClick={() => setApproval('')}>
              返回修改
            </button>
          </div>
        ) : (
          <button
            className="ui-control ui-control-primary"
            disabled={!!issue}
            onClick={() => {
              requestConfirmation?.(d);
              setApproval(current);
            }}
          >
            已核对{label}
            <ChevronRight size={16} />
          </button>
        )}
      </fieldset>
    </section>
  );
}

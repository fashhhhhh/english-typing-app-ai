import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2 } from 'lucide-react';
import { useStorage } from '../storage/StorageContext';
import { genId } from '../storage/localProvider';
import { readDraft } from '../storage/drafts';
import { isObject } from '../storage/schema';
import { loadArticle, type ArticleData } from '../services/articleService';
import { useTypingScroll, useTypingViewport } from '../hooks/useVisualViewport';
import { ManualEditor, Marked } from '../context/Editor';
import { explain } from '../context/evidence';
import { sources, validId, type Card } from '../context/cards';
import {
  allCards,
  delayed,
  eligible,
  expose,
  failed,
  independent,
  respond,
  validAttempt,
  type Exposure,
  type Learning,
  type Response,
  type Skill,
} from '../context/review';

const outcomes = { right: '正确', wrong: '需复习', skip: '已跳过', revealed: '已看答案', excluded: '已排除' };
const label = (e?: Exposure) => (e?.result ? outcomes[e.result] + (e.hinted ? ' · 已提示' : '') : '—');
interface Run {
  session: string;
  queue: string[];
  current: string;
}
function validRun(v: unknown): v is Run {
  return isObject(v) && validId(v.session) && Array.isArray(v.queue) && v.queue.every(validId) && validId(v.current);
}

export function SourceNote({ card }: { card: Card }) {
  const storage = useStorage();
  const [article, setArticle] = useState<ArticleData | null>();
  useEffect(() => {
    let live = true;
    loadArticle(card.articleId, storage)
      .catch(() => null)
      .then((a) => {
        if (live) setArticle(a);
      });
    return () => {
      live = false;
    };
  }, [card.articleId, storage]);
  const paragraph = article?.paragraphs[card.paragraph - 1];
  const matches = paragraph?.en.includes(card.sentence);
  return (
    <details className="text-sm leading-6 text-ui-muted">
      <summary className="cursor-pointer py-2 text-ui-accent">
        {article?.titleZh || '原句快照'} · 第 {card.paragraph} 段 · 核对出处
      </summary>
      {article !== undefined && !matches && <p>原文已变更或不可用，以下为保存时的快照。</p>}
      <p lang="en">
        {matches && paragraph!.en.split(card.sentence)[0]}
        <Marked {...card} />
        {matches && paragraph!.en.slice(paragraph!.en.indexOf(card.sentence) + card.sentence.length)}
      </p>
      {matches && <p>{paragraph!.zh}</p>}
    </details>
  );
}

function Score({ events, review }: { events: Exposure[]; review: boolean }) {
  const block = (skill: Skill) => {
    const scored = events.filter((e) => e.skill === skill && validAttempt(e));
    return (
      <div>
        <dt>{skill === 'sense' ? '辨义' : review ? '复测拼写' : '随堂拼写'}</dt>
        <dd>{scored.length ? scored.filter((e) => e.result === 'right').length + ' / ' + scored.length : '—'}</dd>
      </div>
    );
  };
  return (
    <dl className="study-score">
      {block('sense')}
      {block('spell')}
      <div>
        <dt>待复习</dt>
        <dd>{new Set(events.filter(failed).map((e) => e.cardId)).size}</dd>
      </div>
    </dl>
  );
}

function Quiz({ articleId }: { articleId: string }) {
  const storage = useStorage();
  const [params] = useSearchParams();
  const review = articleId === 'review';
  const skill = params.get('skill') === 'sense' ? 'sense' : 'spell';
  const selected = params.get('card'),
    group = params.get('group');
  const key = review ? 'review-' + skill : articleId + (selected || group ? ':' + (selected || group) : '');
  const [article, setArticle] = useState<ArticleData | null>();
  const [state, setState] = useState<{ data: Learning; run: Run }>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [value, setValue] = useState('');
  const [focused, setFocused] = useState(false);
  const viewport = useTypingViewport(navigator.maxTouchPoints > 0, focused);
  const anchor = useRef<HTMLParagraphElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const firstButton = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useTypingScroll(anchor, viewport, state?.data.events.length ?? 0);
  const edit = params.has('edit');

  function persist(data: Learning, run: Run) {
    if (!storage.saveLearning(data, { key, value: run.current ? run : null })) {
      setError('保存失败，检查本机空间后可重试。');
      return;
    }
    setError('');
    setValue('');
    setState({ data, run });
  }
  function start(reset = false) {
    const data = storage.getLearning();
    const resume = !reset && readDraft('context:' + key, validRun);
    if (resume && data.events.some((e) => e.id === resume.current && e.session === resume.session)) {
      setState({ data, run: resume });
      return;
    }
    const now = Date.now();
    const cards = review
      ? eligible(data, skill, now)
          .slice(0, 1)
          .map((r) => r.card)
      : allCards(data).filter(
          (c) => c.articleId === articleId && (!selected || c.id === selected) && (!group || c.group === group),
        );
    if (!cards.length) {
      setMessage(review ? '暂无到期新句，可在语境记录中随堂重练。' : '没有找到题组，可以返回文章列表手动出题。');
      return;
    }
    const session = genId();
    const first = expose(data, session, cards[0], review ? skill : 'sense', now, review);
    if (first) persist(data, { session, queue: cards.map((c) => c.id), current: first.id });
  }
  useEffect(() => {
    let live = true;
    if (review) start();
    else
      loadArticle(articleId, storage)
        .catch(() => null)
        .then((a) => {
          if (!live) return;
          setArticle(a);
          if (edit) return;
          start();
        });
    return () => {
      live = false;
    };
  }, []);
  const data = state?.data,
    run = state?.run;
  const events = data?.events.filter((e) => e.session === run?.session) ?? [];
  const event = events.find((e) => e.id === run?.current);
  const cards = data ? allCards(data) : [];
  const card = cards.find((c) => c.id === event?.cardId);
  const sense = event?.skill === 'sense';
  const done = !!event?.result;

  function update(response: Response) {
    if (!event || !run) return;
    const latest = storage.getLearning();
    if (!latest.events.some((e) => e.id === event.id)) {
      setMessage('练习记录已变更，请重新进入。');
      return;
    }
    respond(latest, event.id, response, Date.now());
    persist(latest, run);
    if (response.action === 'hint') setValue(value);
  }
  useEffect(() => {
    if (!event) return;
    if (done) nextButton.current?.focus({ preventScroll: true });
    else if (sense) firstButton.current?.focus({ preventScroll: true });
    else input.current?.focus({ preventScroll: true });
    if (!done) window.scrollTo(0, 0);
    function keys(e: KeyboardEvent) {
      if (e.repeat && e.key === 'Enter') e.preventDefault();
      if (e.repeat || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]'))
        return;
      if (sense && !done && /^[123]$/.test(e.key)) update({ action: 'submit', value: Number(e.key) - 1 });
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [event?.id, done]);

  const index = run && card ? run.queue.indexOf(card.id) : 0;
  const spellNext = !review && sense && !!card?.gap;
  function advance(finish = false) {
    if (!run || !event || !done) return;
    const latest = storage.getLearning();
    const next = finish
      ? undefined
      : allCards(latest).find((c) => c.id === (spellNext ? event.cardId : run.queue[index + 1]));
    const current = next && expose(latest, run.session, next, spellNext ? 'spell' : 'sense', Date.now());
    persist(latest, { ...run, current: current?.id || '' });
    window.scrollTo(0, 0);
  }
  if (message || (edit && article === null)) return <p>{message || '无法加载文章，请返回重试。'}</p>;
  if (edit && article) return <ManualEditor article={article} />;
  if (!run)
    return error ? (
      <button className="ui-control" onClick={() => start()}>
        {error} 点击重试
      </button>
    ) : (
      <p>正在读取练习…</p>
    );
  if (!card || !event)
    return (
      <section className="ui-card grid gap-5 p-5 sm:p-8">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <CheckCircle2 className="text-ui-success" />
          本轮小结
        </h1>
        <Score events={events} review={review} />
        <div className="divide-y divide-ui-border">
          {run.queue.map((id) => {
            const c = cards.find((item) => item.id === id);
            const rows = events.filter((e) => e.cardId === id);
            if (!c || !rows.length) return null;
            return (
              <div key={id} className="py-3">
                <p>
                  <b>{c.target}</b> · {c.options[c.answer]}
                </p>
                <p className="text-sm text-ui-muted">
                  辨义 {label(rows.find((e) => e.skill === 'sense'))}　拼写{' '}
                  {label(rows.find((e) => e.skill === 'spell'))}
                </p>
                <SourceNote card={c} />
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap gap-2">
          {events.some(failed) && (
            <Link
              className="ui-control ui-control-outline"
              to="/studio"
              state={{
                targets: cards.filter((c) => events.some((e) => e.cardId === c.id && failed(e))).map((c) => c.target),
                preferred: events.filter(failed).map((e) => 'sense:' + e.cardId),
              }}
            >
              针对这些词练习
            </Link>
          )}
          <Link className="ui-control ui-control-primary" to="/wrongbook">
            语境复习
          </Link>
          <button className="ui-control ui-control-outline" onClick={() => start(true)}>
            {review ? '继续复测' : '重练本组'}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    );

  const gap = review ? card.reviews[event.index] : card.gap;
  const title = review
    ? event.hinted
      ? '提示练习'
      : delayed(event)
        ? '独立复测'
        : '到期巩固'
    : sense
      ? '原文辨义'
      : '换句拼写';
  const unavailable = !review && !article?.paragraphs[card.paragraph - 1]?.en.includes(card.sentence);
  return (
    <div data-keyboard-open={viewport.open} className="grid gap-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{review ? '新句复测' : article?.titleZh || '原句快照'}</h1>
        <span className="text-sm text-ui-muted">
          {sources[card.source]} · {index + 1} / {run.queue.length}
        </span>
      </div>
      <section className="ui-card reading-quiz overflow-hidden">
        <div
          className="h-1.5 bg-ui-subtle"
          role="progressbar"
          aria-label="题目进度"
          aria-valuemin={1}
          aria-valuemax={run.queue.length}
          aria-valuenow={index + 1}
        >
          <div className="h-full bg-ui-accent" style={{ width: ((index + 1) / run.queue.length) * 100 + '%' }} />
        </div>
        <div className={viewport.open ? 'grid gap-2 p-3' : 'grid gap-5 p-4 sm:gap-6 sm:p-8'}>
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-ui-accent">
            <BookOpen size={17} />
            {title} · {review ? (sense ? '辨义' : '拼写') : sense ? '第 ' + card.paragraph + ' 段' : '随堂训练'}
            {!review && card.gap && !viewport.open && (
              <span className="ml-auto text-xs text-ui-muted">{sense ? '第 1 步 · 辨义' : '第 2 步 · 拼写'}</span>
            )}
          </div>
          {unavailable && <p className="text-sm text-ui-muted">原文有变动或已删除，正在使用原句快照。</p>}
          {!review && sense && card.contextBefore && <p className="text-ui-muted">{card.contextBefore}</p>}
          <p
            ref={anchor}
            lang="en"
            className={
              viewport.open
                ? 'overflow-y-auto font-serif text-xl leading-7'
                : 'font-serif text-2xl leading-relaxed sm:text-3xl sm:leading-relaxed'
            }
            style={viewport.open ? { maxHeight: Math.max(42, viewport.height - 180) } : undefined}
          >
            {sense && !review ? (
              <Marked {...card} />
            ) : sense || done ? (
              <Marked sentence={gap.replace('___', card.target)} target={card.target} offset={gap.indexOf('___')} />
            ) : (
              gap
            )}
          </p>
          {sense ? (
            <>
              <p className="font-semibold">这里的 {card.target} 是什么意思？</p>
              <div
                className={
                  'grid gap-2 ' + (card.options.some((o) => o.length > 4) ? 'sm:grid-cols-3' : 'grid-cols-3')
                }
              >
                {card.options.map((o, i) => (
                  <button
                    key={i}
                    disabled={done}
                    ref={i === 0 ? firstButton : undefined}
                    className={
                      'study-choice ' +
                      (done && card.answer === i
                        ? 'border-ui-success text-ui-success correct-choice'
                        : event.chosen === i
                          ? 'border-ui-error text-ui-error bg-ui-error-soft'
                          : 'border-ui-border')
                    }
                    onClick={() => update({ action: 'submit', value: i })}
                  >
                    <small>{done && card.answer === i ? '✓' : event.chosen === i ? '×' : i + 1}</small>
                    {o}
                  </button>
                ))}
              </div>
            </>
          ) : (
            !done && (
              <form
                className="grid gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (value.trim()) update({ action: 'submit', value });
                }}
              >
                {(!review || event.hinted) && (
                  <p className={viewport.open ? 'max-h-12 overflow-y-auto text-sm leading-6' : undefined}>
                    {review ? card.options[card.answer] : card.hintZh}
                  </p>
                )}
                {event.hinted && (
                  <p>
                    首字母 {card.target[0]} · {card.target.length} 个字符
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <input
                    aria-label="拼写目标词"
                    className="study-input"
                    ref={input}
                    placeholder="输入完整词形"
                    value={value}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    maxLength={80}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault();
                    }}
                    onChange={(e) => setValue(e.target.value)}
                  />
                  <button className="ui-control ui-control-primary" disabled={!value.trim()}>
                    检查
                  </button>
                </div>
              </form>
            )
          )}
          {!done && (
            <div className="flex flex-wrap items-center">
              {sense && <span className="mr-auto hidden text-xs text-ui-muted sm:inline">按数字键 1–3 选择词义</span>}
              {!sense && !event.hinted && (
                <button className="ui-control" onClick={() => update({ action: 'hint' })}>
                  提示
                </button>
              )}
              <button className="ui-control" onClick={() => update({ action: 'revealed' })}>
                看答案
              </button>
              <button className="ui-control" onClick={() => update({ action: 'skip' })}>
                跳过
              </button>
            </div>
          )}
          {done && (
            <div role="status" className="rounded-xl bg-ui-subtle p-4 leading-7">
              <b className={failed(event) ? 'text-ui-error' : 'text-ui-success'}>{label(event)}</b>
              <span>
                {' '}
                ·{' '}
                {sense ? card.target + ' 在这里表示' + card.options[card.answer] : '本题练习的原词为 ' + card.target}
              </span>
              {event.submitted && <p>你的回答　{event.submitted}</p>}
              {event.submitted && event.result === 'wrong' && (
                <p className="text-sm">
                  {explain({ kind: 'whole', submitted: event.submitted, target: card.target, gap })}
                </p>
              )}
              {event.result === 'wrong' && !sense && (
                <button className="ui-control text-ui-accent" onClick={() => update({ action: 'exclude' })}>
                  也说得通，排除本题成绩
                </button>
              )}
              <p className="mt-2 text-sm text-ui-muted">
                原文依据 “{card.evidence}”　{card.why}
              </p>
              <SourceNote card={card} />
            </div>
          )}
          {error && (
            <p role="alert" className="text-ui-error">
              {error}
            </p>
          )}
          {done && (
            <div className="flex flex-wrap gap-2">
              <button ref={nextButton} className="ui-control ui-control-primary flex-1" onClick={() => advance()}>
                {spellNext ? '换句拼写' : index + 1 === run.queue.length ? '看本轮小结' : '下一个词'}
                <ArrowRight size={16} />
              </button>
              {(spellNext || index + 1 < run.queue.length) && (
                <button className="ui-control" onClick={() => advance(true)}>
                  结束本轮
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      <Score events={events} review={review} />
      <p className="text-sm leading-6 text-ui-muted">
        {independent(event)
          ? '新句首次作答，间隔满 24 小时才计入延迟指标。'
          : '随堂成绩单独记录。错项 10 分钟后可巩固，复测时使用未见过的新句。'}
      </p>
    </div>
  );
}

export default function ContextPage() {
  const { id } = useParams();
  const location = useLocation();
  return (
    <div className="study-wrap context-page">
      <div className="flex flex-wrap items-center justify-between">
        <Link className="ui-control" to="/articles">
          <ArrowLeft size={16} />
          文章练习
        </Link>
        <div className="hidden flex-wrap md:flex">
          <Link className="ui-control text-ui-accent" to="/assistant">
            帮我组题
          </Link>
          <Link className="ui-control text-ui-accent" to="/wrongbook">
            语境记录
          </Link>
        </div>
      </div>
      <Quiz key={location.pathname + location.search} articleId={id!} />
    </div>
  );
}

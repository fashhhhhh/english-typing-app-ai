import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  BookOpen,
  Check,
  FileText,
  Plus,
  WandSparkles,
  X,
  MessagesSquare,
  BriefcaseBusiness,
  ArrowRight,
} from 'lucide-react';
import { useStorage } from '../storage/StorageContext';
import { genId } from '../storage/localProvider';
import { getWordsByLevel } from '../services/corpusService';
import { getAllArticles, loadArticle, splitParagraphBlocks } from '../services/articleService';
import { normalize, validTarget } from '../context/cards';
import { Marked } from '../context/Editor';
import { explain, practiceChoices, selectChoices, wordEvidence } from '../context/evidence';
import { candidates, localQuestions, localStory, sampleWords, type Candidate } from '../context/local';
import { decode, levels, locate, type Anchor, type Level, type RequestData, type Target } from '../context/contracts';
import { useModel } from '../context/client';
import { Permission } from '../context/Permission';
import { draft, edit, replaceCard, type Draft, type RetryItem } from '../context/draft';
import Preview from '../context/Preview';
import { enter, observe } from '../context/report';
import type { CustomArticle } from '../storage/types';

export function useDictionary() {
  const storage = useStorage();
  const [dictionary, setDictionary] = useState(new Map<string, string>());
  useEffect(() => {
    let live = true;
    getWordsByLevel('cet4', storage)
      .then((pool) => {
        if (live) setDictionary(new Map(pool.map(([k, v]) => [normalize(k), v])));
      })
      .catch(() => {
        if (live) setDictionary(new Map());
      });
    return () => {
      live = false;
    };
  }, [storage]);
  return dictionary;
}

export function WordPicker({ words, change }: { words: string[]; change: (next: string[]) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  function add() {
    const next = [
      ...new Set([
        ...words,
        ...text
          .split(/[,\n，、]+/)
          .map(normalize)
          .filter(Boolean),
      ]),
    ];
    if (next.length > 5 || !next.every(validTarget)) {
      setError('最多 5 个英文词或短语，用逗号分开。');
      return;
    }
    change(next);
    setText('');
    setError('');
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2 empty:hidden">
        {words.map((w) => (
          <button
            key={w}
            aria-label={'移除目标词 ' + w}
            className="ui-control bg-ui-accent-soft text-ui-accent"
            onClick={() => change(words.filter((x) => x !== w))}
          >
            {w}
            <X size={14} />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input
          className="study-input"
          placeholder="输入词或短语，用逗号分开"
          aria-label="添加目标词"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) add();
          }}
        />
        <button className="ui-control ui-control-outline" disabled={!text.trim()} onClick={add}>
          <Plus size={16} />
          添加
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-ui-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function Options({
  topic,
  level,
  length,
  setTopic,
  setLevel,
  setLength,
}: {
  topic: string;
  level: Level;
  length: number;
  setTopic: (v: string) => void;
  setLevel: (v: Level) => void;
  setLength: (n: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-[2fr_1fr_1fr]">
      <label className="col-span-2 sm:col-span-1">
        短文主题
        <input className="study-input" value={topic} maxLength={80} onChange={(e) => setTopic(e.target.value)} />
      </label>
      <label>
        难度
        <select className="study-input" value={level} onChange={(e) => setLevel(e.target.value as Level)}>
          {Object.entries(levels).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        目标词数
        <input
          type="number"
          className="study-input"
          min={40}
          max={200}
          value={length || ''}
          onChange={(e) => setLength(+e.target.value)}
        />
      </label>
    </div>
  );
}
export function useGeneration(entry: 'studio' | 'assistant' = 'studio') {
  const service = useModel();
  const task = useRef('');
  function begin() {
    if (!task.current) {
      task.current = genId();
      enter(task.current, entry);
    }
    return task.current;
  }
  useEffect(() => {
    begin();
  }, []);
  const [preview, setPreview] = useState<Draft>();
  const [message, setMessage] = useState('');
  const revision = useRef(0);
  function cancel() {
    revision.current++;
    if (preview || service.running) {
      observe(task.current, 'cancelled');
      task.current = '';
    }
    if (service.running) service.cancel();
    setPreview(undefined);
    setMessage('已取消，未写入题组。');
  }
  async function generate(
    req: RequestData,
    anchors: Map<string, Anchor>,
    pasted?: CustomArticle,
    replace?: RetryItem,
  ) {
    const job = ++revision.current;
    setMessage('');
    const id = replace && preview ? preview.id : begin();
    if (!replace) observe(id, 'requested', req.items.length, 'model');
    const start = Date.now();
    try {
      const { result, meta } = await service.request(req);
      if (job !== revision.current) return;
      const decoded = decode(result, req, id, anchors);
      observe(
        id,
        decoded.cards.length ? 'returned' : 'invalid',
        replace && preview ? preview.cards.length : decoded.cards.length,
        'model',
        meta.ms,
        meta,
      );
      if (!decoded.cards.length) {
        setMessage('无有效题，可修订后重试。' + decoded.issues.join('　'));
        return;
      }
      if (replace && preview) {
        const card = { ...decoded.cards[0], id: replace.id, senseKey: replace.senseKey };
        const next = preview.cards.some((c) => c.id === replace.id)
          ? replaceCard(preview, card)
          : edit(preview, {
              cards: [...preview.cards, card],
              issues: preview.issues.filter((s) => !s.startsWith(card.target + ' · ')),
            });
        setPreview({ ...next, meta, missing: preview.missing?.filter((c) => c.id !== replace.id) });
        return;
      }
      if (pasted) decoded.article = pasted;
      const next = draft(
        id,
        decoded,
        req.items.map((t) => t.target),
        !!decoded.article,
        meta,
      );
      next.missing = req.items.flatMap((t) => {
        const key = id + '-' + t.id;
        if (next.cards.some((c) => c.id === key)) return [];
        const anchor = anchors.get(t.id) || (next.article && locate(next.article, t.target));
        return anchor ? [{ ...anchor, target: t.target, sense: t.sense, id: key, senseKey: 'model:' + key }] : [];
      });
      setPreview(next);
      return next;
    } catch (e) {
      observe(
        id,
        e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed',
        0,
        'model',
        Date.now() - start,
      );
      if (job === revision.current && !(e instanceof DOMException && e.name === 'AbortError'))
        setMessage(e instanceof Error ? e.message + '。草稿已保留，可重试。' : '服务不可用');
    }
  }
  function retry(c: RetryItem, level: Level) {
    const { articleId, paragraph, sentence, offset } = c;
    return generate(
      {
        kind: 'context',
        items: [{ id: 'q0', target: c.target, sentence, sense: c.sense }],
        level,
        promptVersion: 'B',
      },
      new Map([['q0', { articleId, paragraph, sentence, offset }]]),
      undefined,
      c,
    );
  }
  return { service, preview, setPreview, message, setMessage, cancel, generate, retry, begin };
}

export default function StudioPage() {
  const storage = useStorage(),
    dictionary = useDictionary();
  const [params] = useSearchParams();
  const origin = useLocation().state as { targets?: string[]; preferred?: string[]; fromWords?: boolean } | null;
  const source = origin?.targets;
  const { service, preview, setPreview, message, setMessage, cancel, generate, retry, begin } = useGeneration();
  const [mode, setMode] = useState(params.has('article') ? 'passage' : 'words');
  const [words, setWords] = useState<string[]>([]);
  const [topic, setTopic] = useState('求职面试');
  const [level, setLevel] = useState<Level>('cet4');
  const [length, setLength] = useState(100);
  const [articleId, setArticleId] = useState(params.get('article') || 'after-twenty-years');
  const [paragraph, setParagraph] = useState(1);
  const [paragraphs, setParagraphs] = useState<string[]>([]);
  const [raw, setRaw] = useState('');
  const [selected, setSelected] = useState<Candidate[]>([]);
  const [pasteId] = useState(() => 'custom-' + genId());
  const [more, setMore] = useState(10);
  const [ignored, setIgnored] = useState<string[]>([]);
  const choices = useMemo(() => practiceChoices(storage, Date.now()), [storage]);
  const [preferred, setPreferred] = useState(
    () => new Set(origin?.fromWords ? choices.filter((w) => !w.cardId).map((w) => w.id) : origin?.preferred),
  );
  const book = useMemo(() => selectChoices(choices, preferred), [choices, preferred]);
  const articles = useMemo(() => getAllArticles(storage), [storage]);
  const options = articleId === 'paste' ? splitParagraphBlocks(raw) : paragraphs;
  const text = options[paragraph - 1] || '';
  const pool = useMemo(
    () => candidates(articleId === 'paste' ? pasteId : articleId, paragraph, text, dictionary, book),
    [pasteId, articleId, paragraph, text, dictionary, book],
  );
  const passage = mode === 'passage';
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const initial = source?.length ? source : choices.map((w) => w.target);
    setWords([...new Set(initial.map(normalize).filter(validTarget))].slice(0, 5));
  }, [source, choices]);
  useEffect(() => {
    let live = true;
    setParagraphs([]);
    setSelected([]);
    setParagraph(1);
    if (articleId !== 'paste')
      loadArticle(articleId, storage)
        .then((a) => {
          if (live && a) setParagraphs(a.paragraphs.map((p) => p.en));
        })
        .catch(() => {
          if (live) setMessage('读取文章失败，可切换文章或粘贴材料。');
        });
    return () => {
      live = false;
    };
  }, [articleId, storage]);
  useEffect(() => {
    if (preview?.id) section.current?.scrollIntoView({ block: 'start' });
  }, [preview?.id]);
  const targets: Target[] = words.map((target, i) => {
    const w = book.find((x) => normalize(x.target) === target);
    const sense = w?.cardId ? w.label : undefined;
    const meaning = sense ? undefined : dictionary.get(target) || w?.label;
    return {
      id: 'q' + i,
      target,
      meaning: meaning?.slice(0, 100) || undefined,
      sense,
      focus: ignored.includes(target) ? undefined : (w?.mistake?.index ?? w?.focus),
    };
  });
  function start(model: boolean, story = true) {
    setMessage('');
    if (!passage && model && (!topic.trim() || length < 40 || length > 200 || !Number.isInteger(length))) {
      setMessage('请填写主题和 40–200 之间的整数词数。');
      return;
    }
    const pasted: CustomArticle | undefined =
      passage && articleId === 'paste'
        ? {
            id: pasteId,
            title: '自选材料 · ' + text.slice(0, 26),
            titleEn: '',
            author: '自定义',
            intro: '自选段落练习',
            paragraphs: options.map((en) => ({ en, zh: '' })),
            level: 'intermediate',
            createdAt: Date.now(),
          }
        : undefined;
    if (model && passage) {
      const anchors = new Map<string, Anchor>();
      const items = selected.map(({ articleId, paragraph, sentence, offset, target }, i) => {
        const id = 'q' + i;
        anchors.set(id, { articleId, paragraph, sentence, offset });
        return { id, target, sentence };
      });
      return generate({ kind: 'context', items, level, promptVersion: 'B' }, anchors, pasted);
    }
    if (model) return generate({ kind: 'practice', items: targets, topic, level, length }, new Map());
    const id = begin(),
      startTime = Date.now();
    observe(id, 'requested', passage ? selected.length : targets.length, 'local');
    const result = passage ? localQuestions(id, selected) : localStory(id, targets, story);
    observe(id, 'returned', result.cards.length, 'local', Date.now() - startTime);
    if (pasted) result.article = pasted;
    setPreview(draft(id, result, passage ? selected.map((c) => c.target) : words, !!result.article));
  }
  return (
    <div className="study-wrap studio-page">
      <header className="tool-header">
        <h1 className="page-title">
          <WandSparkles size={22} />
          个性化练习
        </h1>
        <span className="mode-label">{service.model ? '已配置模型' : '本地模式'}</span>
        <Link className="ui-control" to="/assistant">
          <MessagesSquare size={17} />
          帮我组题
        </Link>
      </header>
      <Permission service={service} />
      {!preview && (
        <fieldset disabled={service.running} className="ui-card grid min-w-0 gap-4 p-4 sm:p-6">
          <div>
            <h2 className="text-xl font-semibold">这次想练哪些词？</h2>
            <p className="mt-1 text-sm leading-6 text-ui-muted">选择 1–5 个词，预览文章和题目，确认后保存。</p>
          </div>
          <div className="study-tabs grid grid-cols-2 gap-1 rounded-2xl bg-ui-subtle p-1">
            <button className="ui-control" aria-pressed={!passage} onClick={() => setMode('words')}>
              <BookOpen size={16} />
              选词组题
            </button>
            <button className="ui-control" aria-pressed={passage} onClick={() => setMode('passage')}>
              <FileText size={16} />
              从文章提取
            </button>
          </div>
          {passage ? (
            <>
              <label>
                选择文章
                <select className="study-input" value={articleId} onChange={(e) => setArticleId(e.target.value)}>
                  <option value="paste">粘贴自定义材料</option>
                  {articles.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.titleZh}
                    </option>
                  ))}
                </select>
              </label>
              {articleId === 'paste' && (
                <label>
                  英文原文 · 确认时将整篇存入本机
                  <textarea
                    rows={5}
                    className="study-input"
                    maxLength={30000}
                    value={raw}
                    onChange={(e) => {
                      setRaw(e.target.value);
                      setParagraph(1);
                      setSelected([]);
                    }}
                  />
                </label>
              )}
              <label>
                选择段落
                <select
                  className="study-input"
                  value={paragraph}
                  onChange={(e) => {
                    setParagraph(+e.target.value);
                    setSelected([]);
                  }}
                >
                  {options.map((p, i) => (
                    <option key={i} value={i + 1}>
                      第 {i + 1} 段 · {p.slice(0, 36)}
                    </option>
                  ))}
                </select>
              </label>
              <p lang="en" className="max-h-40 overflow-auto rounded-xl bg-ui-subtle p-3 leading-7">
                {text}
              </p>
              <p className="text-sm">本地候选 · 已选 {selected.length}/5　词表释义需结合原句核对</p>
              <div className="grid max-h-80 gap-2 overflow-y-auto p-1">
                {pool.map((c) => {
                  const checked = selected.some((v) => v.target === c.target);
                  return (
                    <button
                      key={c.target}
                      aria-pressed={checked}
                      disabled={!checked && selected.length >= 5}
                      className={
                        'rounded-xl border p-3 text-left text-sm ' +
                        (checked ? 'border-ui-accent bg-ui-accent-soft' : 'border-ui-border')
                      }
                      onClick={() =>
                        setSelected(checked ? selected.filter((v) => v.target !== c.target) : [...selected, c])
                      }
                    >
                      <b>
                        {checked && '✓ '}
                        {c.target}
                      </b>
                      　{c.meaning || '待补义项'} · {c.reason}
                      <span className="mt-1 block text-ui-muted">
                        <Marked {...c} />
                      </span>
                    </button>
                  );
                })}
                {!pool.length && <p className="text-ui-muted">暂无候选，可更换段落或从文章库手动选词。</p>}
              </div>
            </>
          ) : (
            <>
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                  <h2 className="font-semibold">目标词 · {words.length}/5</h2>
                  {words.length > 0 && (
                    <div className="flex flex-wrap items-center">
                      <button className="ui-control text-ui-accent" onClick={() => setWords(sampleWords)}>
                        使用求职示例词
                      </button>
                      <button className="ui-control" onClick={() => setWords([])}>
                        清空选择
                      </button>
                    </div>
                  )}
                </div>
                <WordPicker words={words} change={setWords} />
              </div>
              {source?.length ? <p className="text-sm text-ui-muted">已从本轮错项优先选取，最多 5 词。</p> : null}
              {!words.length && (
                <div className="sample-block">
                  <span className="study-symbol mint">
                    <BriefcaseBusiness size={21} />
                  </span>
                  <div>
                    <strong>试一组求职面试词</strong>
                    <p>{sampleWords.join(', ')}</p>
                  </div>
                  <button className="ui-control ui-control-primary" onClick={() => setWords(sampleWords)}>
                    使用求职示例词 <ArrowRight size={15} />
                  </button>
                </div>
              )}
              {words.length > 0 && words.length < 5 && !book.length && (
                <div className="flex flex-wrap items-center gap-1 text-xs text-ui-muted">
                  <span>还可以添加</span>
                  {sampleWords
                    .filter((w) => !words.includes(w))
                    .map((w) => (
                      <button key={w} className="ui-control text-ui-accent" onClick={() => setWords([...words, w])}>
                        <Plus size={14} />
                        {w}
                      </button>
                    ))}
                </div>
              )}
              {book.length > 0 && (
                <details open>
                  <summary className="text-sm">错词候选 · 到期和反复失误优先</summary>
                  <div className="max-h-72 divide-y divide-ui-border overflow-auto">
                    {book.slice(0, more).map((w) => {
                      const key = normalize(w.target),
                        checked = words.includes(key);
                      const alternatives = choices.filter((v) => normalize(v.target) === key);
                      const focus = w.mistake?.index ?? w.focus;
                      return (
                        <div key={w.id} className="py-2 text-sm">
                          <button
                            className="ui-control"
                            aria-pressed={checked}
                            disabled={!validTarget(key) || (!checked && words.length >= 5)}
                            onClick={() => setWords(checked ? words.filter((t) => t !== key) : [...words, key])}
                          >
                            {checked ? <Check size={15} /> : <Plus size={15} />}
                            {w.target}
                          </button>
                          　{w.wrongCount} 轮失误 · {w.nextReviewAt <= Date.now() ? '已到期' : '已排期'}
                          {alternatives.length > 1 && (
                            <select
                              className="study-input"
                              aria-label={w.target + ' 练习重点'}
                              value={w.id}
                              onChange={(e) => {
                                const next = new Set(preferred);
                                for (const other of alternatives) next.delete(other.id);
                                next.add(e.target.value);
                                setPreferred(next);
                                setIgnored((old) => old.filter((t) => t !== key));
                              }}
                            >
                              {alternatives.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.cardId ? '语境 · ' + v.label : '普通拼写'}
                                </option>
                              ))}
                            </select>
                          )}
                          <p className="text-ui-muted">
                            {w.cardId
                              ? '语境错项 · ' +
                                w.label +
                                (w.feedback && !ignored.includes(key) ? '　' + w.feedback : '')
                              : ignored.includes(key)
                                ? '本轮已忽略错因'
                                : explain(wordEvidence(w))}
                            {(w.mistake || w.feedback) && !ignored.includes(key) && (
                              <button className="ui-control text-xs" onClick={() => setIgnored([...ignored, key])}>
                                不是这个原因
                              </button>
                            )}
                          </p>
                          {checked && focus !== undefined && !ignored.includes(key) && (
                            <PositionPractice key={w.id} target={w.target} index={focus} />
                          )}
                        </div>
                      );
                    })}
                    {more < book.length && (
                      <button className="ui-control" onClick={() => setMore(more + 20)}>
                        更多错词
                      </button>
                    )}
                  </div>
                </details>
              )}
              {service.model && <Options {...{ topic, level, length, setTopic, setLevel, setLength }} />}
            </>
          )}
          <div className="flex flex-wrap gap-2 border-t border-ui-border pt-4">
            {service.model && (
              <button
                disabled={passage ? !selected.length : !words.length}
                className="ui-control ui-control-primary"
                onClick={() => start(true)}
              >
                模型生成{passage ? '语境题' : '短文和练习'}
              </button>
            )}
            <button
              disabled={passage ? !selected.length : !words.length}
              className={'ui-control ' + (service.model ? 'ui-control-outline' : 'ui-control-primary')}
              onClick={() => start(false)}
            >
              {passage ? '本地出题' : '本地求职短文'}
            </button>
            {!passage && (
              <button
                disabled={!words.length}
                className="ui-control ui-control-outline"
                onClick={() => start(false, false)}
              >
                只练词句
              </button>
            )}
          </div>
          <p className="text-xs leading-5 text-ui-muted">
            本地练习使用预写例句和四级词表。{!service.model && '自选主题和难度需先填写个人 API Key。'}
          </p>
        </fieldset>
      )}
      {message && (
        <p role="alert" className="text-sm text-ui-error">
          {message}
        </p>
      )}
      <div className="scroll-mt-16 empty:hidden" ref={section}>
        {preview && (
          <Preview
            value={preview}
            change={setPreview}
            cancel={cancel}
            busy={service.running}
            retry={service.model ? (c) => retry(c, level) : undefined}
          />
        )}
      </div>
    </div>
  );
}

function PositionPractice({ target, index }: { target: string; index: number }) {
  const [answer, setAnswer] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-base">
        {target.slice(0, index)}_{target.slice(index + 1)}
      </span>
      <input
        className="study-input w-16"
        maxLength={1}
        aria-label={'填第 ' + (index + 1) + ' 位'}
        autoCapitalize="off"
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
      />
      <span role="status">{answer && (normalize(answer) === normalize(target[index]) ? '正确' : '再试试')}</span>
    </div>
  );
}

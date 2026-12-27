import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUp,
  ArrowUpRight,
  MessagesSquare,
  Square,
  ChartNoAxesCombined,
  BookMarked,
  NotebookPen,
  ListChecks,
  ShieldCheck,
  PencilLine,
  Check,
  Sparkles,
  ChevronRight,
} from 'lucide-react';
import { assist, creationCalls, guard, parseIntent, type Plan } from '../context/agent';
import type { Step } from '../context/tools';
import { draft, operation, type Draft } from '../context/draft';
import { localStory, sampleWords } from '../context/local';
import { useStorage } from '../storage/StorageContext';
import { observe } from '../context/report';
import { Permission } from '../context/Permission';
import Preview from '../context/Preview';
import { useDictionary, useGeneration } from '../context/useGeneration';
import { Options, WordPicker } from '../context/GenerationFields';

const shortcuts = [
  {
    label: '最近进度',
    hint: '查看题量和独立拼对情况',
    icon: ChartNoAxesCombined,
    tone: 'ocean',
    value: '我最近练了多少题，独立拼对多少？',
  },
  {
    label: '常错词',
    hint: '找出反复拼错的词',
    icon: BookMarked,
    tone: 'amber',
    value: '我最近有哪些词常错？只列出来。',
  },
  {
    label: '错词写短文',
    hint: '用错词练求职面试短文',
    icon: NotebookPen,
    tone: 'mint',
    value: '用我最近的错词写一篇关于求职面试的四级短文，出五道题。',
  },
  {
    label: '指定词组题',
    hint: '用 apply 和 practice 试练',
    icon: ListChecks,
    tone: 'violet',
    value: '只用 apply 和 practice 组题，不要查记录。',
  },
];

const toolLabels: Record<Step['name'], string> = {
  get_wrong_words: '筛选错词',
  get_word_mastery: '核对掌握程度',
  get_learning_history: '汇总学习记录',
  lookup_word: '查四级词表',
  generate_article: '生成文章',
  create_practice: '创建题目草稿',
  save_vocabulary: '请求保存确认',
};

export default function AssistantPage() {
  const storage = useStorage(),
    dictionary = useDictionary();
  const { service, preview, setPreview, message, setMessage, cancel, generate, retry, begin } =
    useGeneration('assistant');
  const [text, setText] = useState('');
  const [intent, setIntent] = useState('');
  const [useTools, setUseTools] = useState(false);
  const remote = !!service.model && useTools;
  const [answer, setAnswer] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [plan, setPlan] = useState<Plan>();
  const [length, setLength] = useState(100);
  const [thinking, setThinking] = useState(false);
  const active = useRef<AbortController>();
  const previewRef = useRef<HTMLDivElement>(null);
  const busy = thinking || service.running;
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (preview) previewRef.current?.scrollIntoView({ block: 'start' });
  }, [preview?.id]);
  function stop() {
    active.current?.abort();
    cancel();
    setIntent('');
    setAnswer('已取消，本次未保存。');
    setMessage('');
    setText('');
    setPlan(undefined);
    setSteps([]);
    setThinking(false);
  }
  async function ask(value: string) {
    const request = value.trim();
    if (!request) return;
    if (parseIntent(request).cancel) {
      stop();
      return;
    }
    if (busy) return;
    if (preview && !window.confirm('开始新请求将放弃当前未保存的预览，继续吗？')) return;
    stop();
    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur();
    setAnswer('');
    setIntent(request);
    setThinking(true);
    const controller = new AbortController();
    active.current = controller;
    try {
      const next = await assist(
        request,
        storage,
        dictionary,
        remote ? service.request : undefined,
        controller.signal,
        (step) => setSteps((old) => [...old, step]),
      );
      if (controller.signal.aborted) return;
      setAnswer(next.answer);
      setPlan(next.plan);
    } catch (e) {
      if (controller.signal.aborted) return;
      setMessage(
        e instanceof DOMException
          ? '已取消，未保存。'
          : (e instanceof Error ? e.message : '本次操作未完成。') + ' 可切换本地模式或手动组题。',
      );
    } finally {
      if (!controller.signal.aborted) setThinking(false);
    }
  }
  async function create(useModel: boolean) {
    if (!plan || busy) return;
    const words = plan.words;
    const items = words.map((target, i) => ({
      id: 'q' + i,
      target,
      meaning: plan.senses.has(target) ? undefined : dictionary.get(target)?.slice(0, 100) || undefined,
      sense: plan.senses.get(target),
    }));
    try {
      const calls = creationCalls(plan, steps);
      let next: Draft | undefined;
      if (useModel) {
        if (plan.story && (!plan.topic.trim() || !Number.isInteger(length) || length < 40 || length > 200)) {
          setMessage('请填写主题和 40–200 之间的整数词数。');
          return;
        }
        next = await generate(
          {
            kind: 'practice',
            items,
            topic: plan.story ? plan.topic : '词句练习',
            length,
            level: plan.level,
            sentencesOnly: !plan.story,
          },
          new Map(),
        );
      } else {
        const id = begin(),
          start = Date.now();
        observe(id, 'requested', items.length, 'local');
        next = draft(id, localStory(id, items, plan.story), words);
        observe(id, 'returned', next.cards.length, 'local', Date.now() - start);
        setPreview(next);
        setMessage('');
      }
      if (!next) return;
      const count = next.cards.length;
      setSteps((old) => [
        ...old,
        ...calls.map(({ name }) => ({
          name,
          summary:
            name === 'generate_article'
              ? (useModel ? '模型生成' : '本地句库') + ' · 短文 1 篇，待确认'
              : '已生成 ' + count + ' 道候选题，待核对。',
        })),
      ]);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '生成失败，请重试。');
    }
  }
  function approval(d: Draft) {
    const reads = steps.filter((s) => s.name !== 'save_vocabulary');
    const call = guard(
      { name: 'save_vocabulary', args: { draftId: d.id, revision: d.revision, operationId: operation(d) } },
      reads,
    );
    setSteps([...reads, { name: call.name, summary: '请求确认第 ' + d.revision + ' 版，尚未写入。' }]);
  }
  const changePlan = (patch: Partial<Plan>) => {
    if (plan) setPlan({ ...plan, ...patch });
  };
  return (
    <div className={'study-wrap assistant-page' + (intent ? ' has-request' : '')}>
      <header className="tool-header">
        <h1 className="page-title">
          <MessagesSquare size={23} />
          学习助手
        </h1>
        <span className="mode-label">{remote ? '模型选工具' : '本地规则'}</span>
        <Link className="ui-control" to="/studio">
          <PencilLine size={16} />
          手动组题
        </Link>
      </header>
      <section className="assistant-start">
        {!intent && (
          <div className="assistant-heading">
            <h2>想查学习记录，还是练几个词？</h2>
            <p>直接提问，或选择一个任务。</p>
            <div className="flash-art" aria-hidden="true">
              <span>Aa</span>
              <i>
                <Check size={18} strokeWidth={3} />
              </i>
              <Sparkles size={22} />
            </div>
          </div>
        )}
        <div className="task-tiles">
          {shortcuts.map(({ label, hint, value, icon: Icon, tone }) => (
            <button key={label} disabled={busy} className="task-tile" onClick={() => ask(value)}>
              <span className={'study-symbol ' + tone}>
                <Icon size={21} aria-hidden />
              </span>
              <span>
                <strong>{label}</strong>
                {!intent && <small>{hint}</small>}
              </span>
              {!intent && <ArrowUpRight size={17} aria-hidden />}
            </button>
          ))}
        </div>
        <form
          className="question-box"
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <textarea
            aria-label="学习需求"
            maxLength={500}
            rows={intent ? 1 : 3}
            placeholder={intent ? '输入新需求或“取消”' : shortcuts[2].value}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.shiftKey) {
                e.preventDefault();
                ask(text);
              }
            }}
          />
          <div>
            {!intent && <span className="hidden sm:inline">Enter 发送　Shift + Enter 换行</span>}
            <button
              className="ui-control ui-icon-control ui-control-primary"
              aria-label="发送需求"
              disabled={!text.trim() || (busy && !parseIntent(text).cancel)}
            >
              <ArrowUp size={20} />
            </button>
          </div>
        </form>
        {service.model && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={remote}
              disabled={busy || !!preview}
              onChange={(e) => {
                setUseTools(e.target.checked);
                setIntent('');
                setSteps([]);
                setAnswer('');
                setPlan(undefined);
              }}
            />
            使用模型选择工具 · 每次外发都需确认
          </label>
        )}
        <Permission service={service} />
        {!intent && (
          <p className="assistant-note">
            <ShieldCheck size={16} /> 按需读取本机记录，练习经你确认后才会保存。
          </p>
        )}
      </section>
      {(answer || busy || message || steps.length > 0) && (
        <div className="ui-card grid gap-2 p-4 sm:p-5">
          {intent && <p className="text-sm text-ui-muted">你的需求　{intent}</p>}
          <div role="status" className="whitespace-pre-line leading-7">
            {answer || (busy && '正在处理…')}
          </div>
          {steps.length > 0 && (
            <details open={!!plan} className="tool-log text-sm text-ui-muted">
              <summary>工具记录 · {steps.length} 步</summary>
              <ol className="grid gap-3 border-l-2 border-ui-border pl-4">
                {steps.map((s) => (
                  <li key={s.name}>
                    <strong className="mr-2 text-ui-accent">{toolLabels[s.name]}</strong>
                    <code className="text-xs">{s.name}</code>
                    <p className="whitespace-pre-line leading-6">{s.summary}</p>
                  </li>
                ))}
              </ol>
            </details>
          )}
          {message && (
            <p role="alert" className="text-sm text-ui-error">
              {message}
            </p>
          )}
          <div className="flex flex-wrap gap-2 empty:hidden">
            {message && !busy && !preview && !plan && (
              <button className="ui-control ui-control-outline" onClick={() => ask(intent)}>
                重试
              </button>
            )}
            {busy && (
              <button className="ui-control" onClick={stop}>
                <Square size={14} />
                取消任务
              </button>
            )}
          </div>
        </div>
      )}
      {plan && !preview && (
        <fieldset disabled={busy} className="ui-card grid min-w-0 gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between">
            <h2 className="font-semibold">核对候选 · {plan.words.length} 词</h2>
            {plan.words.length < Math.min(5, plan.count) && (
              <button
                className="ui-control text-ui-accent"
                onClick={() =>
                  changePlan({
                    words: [...new Set([...plan.words, ...sampleWords])].slice(
                      0,
                      Math.max(plan.count, plan.words.length + 1),
                    ),
                  })
                }
              >
                用示例词补充
              </button>
            )}
          </div>
          <WordPicker words={plan.words} change={(words) => changePlan({ words })} />
          {plan.story && service.model && (
            <Options
              topic={plan.topic}
              level={plan.level}
              length={length}
              setTopic={(topic) => changePlan({ topic })}
              setLevel={(level) => changePlan({ level })}
              setLength={setLength}
            />
          )}
          <p className="text-sm text-ui-muted">
            {plan.story ? '本地短文采用求职面试句库，自选主题和难度需配置模型。' : '使用本地例句。'}{' '}
            请在预览中核对词义。
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {service.model && (
              <button
                disabled={!plan.words.length}
                onClick={() => create(true)}
                className="ui-control ui-control-primary"
              >
                {plan.story ? '模型生成短文与练习' : '模型生成例句与练习'}
              </button>
            )}
            <button
              disabled={!plan.words.length}
              onClick={() => create(false)}
              className={'ui-control ' + (service.model ? 'ui-control-outline' : 'ui-control-primary')}
            >
              {plan.story ? '本地求职短文' : '本地组题'} · {plan.words.length} 题 <ChevronRight size={16} />
            </button>
            <button className="ui-control ml-auto" onClick={stop}>
              取消任务
            </button>
          </div>
        </fieldset>
      )}
      <div className="scroll-mt-16 empty:hidden" ref={previewRef}>
        {preview && (
          <Preview
            value={preview}
            change={(d) => {
              setPreview(d);
              setSteps((old) => old.filter((s) => s.name !== 'save_vocabulary'));
            }}
            busy={service.running}
            cancel={stop}
            requestConfirmation={approval}
            retry={service.model ? (c) => retry(c, plan?.level || 'cet4') : undefined}
          />
        )}
      </div>
    </div>
  );
}

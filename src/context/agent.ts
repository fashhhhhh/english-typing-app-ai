import { isObject } from '../storage/schema.ts';
import type { StorageProvider } from '../storage/types.ts';
import { normalize, validTarget, validText } from './cards.ts';
import type { Level } from './contracts.ts';
import { practicePool, wordEvidence } from './evidence.ts';
import { records } from './review.ts';
import { validCall, validWords, type Call, type Step } from './tools.ts';
import type { RunModel } from './client.ts';

export function parseIntent(text: string) {
  const cancel = /^\s*(取消|停止|算了|不用了|不要保存|cancel)[。！!\s]*$/i.test(text);
  const words = [
    ...new Set(
      (text.match(/[a-z]+(?:['-][a-z]+)*/gi) ?? [])
        .map(normalize)
        .filter((w) => validTarget(w) && !['cet', 'ai', 'and', 'or'].includes(w)),
    ),
  ];
  const denied = /(不|别|禁止|无需|仅用给定|只用给定).{0,8}(查|读|记录|历史|个人|错词)/.test(text);
  const wrong = !denied && /错词|错题|拼错|常错|出错|错的词|错过的词|易错|错了|错误/.test(text);
  const mastery = !denied && /掌握|熟练|会拼|学会/.test(text) && words.length > 0;
  const history = !denied && /记录|进度|学了|练了|成绩|学习情况|正确率|打卡|学习历史|最近练|复习情况/.test(text);
  const story = /短文|文章|故事|作文/.test(text);
  const compose =
    !/只列|只查|不要(出题|组题|练习)/.test(text) &&
    (story || /出.{0,5}题|组题|练习|练一练|测验|考我|考考|复习一下/.test(text));
  const countMatch = text.match(/(\d+|[一二两三四五六七八九十])\s*(?:道|个)?\s*题/);
  const count = countMatch
    ? Number(countMatch[1]) || '一二三四五六七八九十'.indexOf(countMatch[1].replace('两', '二')) + 1
    : words.length || 5;
  const level: Level = /六级|cet-?6/i.test(text) ? 'cet6' : /初级|简单/.test(text) ? 'basic' : 'cet4';
  const topic = /求职|面试/.test(text)
    ? '求职面试'
    : text.match(/(?:关于|围绕|主题为|主题是)([^。，“”]{1,30}?)(?:的|主题|四级|六级|短文|文章|$)/)?.[1] || '';
  return { cancel, words, denied, wrong, mastery, history, compose, story, count, level, topic };
}
type Intent = ReturnType<typeof parseIntent>;
export interface Plan {
  words: string[];
  senses: Map<string, string>;
  topic: string;
  level: Level;
  story: boolean;
  count: number;
}
export interface AssistantResult {
  answer: string;
  steps: Step[];
  plan?: Plan;
}

function historySummary(storage: StorageProvider, limit: number) {
  const recent = storage.getHistory().slice(0, limit);
  const events = storage
    .getLearning()
    .events.filter((e) => e.result && e.result !== 'excluded')
    .slice(-limit);
  const stats = recent.map((r) => r.wordStats).filter((s) => s !== undefined);
  const tested = stats.reduce((n, s) => n + s.tested, 0);
  const correct = stats.reduce((n, s) => n + s.independent, 0);
  const total = stats.reduce((n, s) => n + s.total, 0);
  if (!recent.length && !events.length) return '暂无学习记录，完成练习后再来查看。';
  const normal = recent.length
    ? '最近 ' +
      recent.length +
      ' 轮打字，单词练习 ' +
      recent.filter((r) => r.mode === 'word').length +
      ' 轮，文章 ' +
      recent.filter((r) => r.mode === 'article').length +
      ' 轮。有逐词统计的题量 ' +
      (stats.length ? total : '未知') +
      '，独立首拼 ' +
      (tested ? correct + '/' + tested : '暂无数据') +
      '。'
    : '';
  return (
    normal +
    (events.length
      ? '最近 ' + events.length + ' 次语境作答，答对 ' + events.filter((e) => e.result === 'right').length + ' 次。'
      : '')
  );
}

function masterySummary(storage: StorageProvider, words: string[]) {
  const progress = storage.getProgress(),
    senses = records(storage.getLearning());
  return words
    .map((w) => {
      const p = progress.find((x) => normalize(x.target) === w);
      const rows = senses.filter(
        (r) => normalize(r.card.target) === w && (r.sense.due || r.spell.due || r.sense.stage || r.spell.stage),
      );
      return (
        w +
        ' 拼写' +
        (p ? (p.stage === 3 ? '已掌握' : '阶段 ' + p.stage + '/3') : '未知') +
        '，语境义项' +
        (rows.length
          ? rows
              .map(
                (r) => r.card.options[r.card.answer] + ' 辨义 ' + r.sense.stage + '/3、拼写 ' + r.spell.stage + '/3',
              )
              .join('，')
          : '未知')
      );
    })
    .join('。')
    .slice(0, 1500);
}

function localNext(i: Intent, steps: Step[], available: string[]): Call | undefined {
  const ran = (name: Call['name']) => steps.some((s) => s.name === name);
  if (i.wrong && !ran('get_wrong_words')) return { name: 'get_wrong_words', args: { limit: Math.min(5, i.count) } };
  if ((i.mastery || (i.wrong && i.compose)) && available.length && !ran('get_word_mastery'))
    return { name: 'get_word_mastery', args: { words: available } };
  if (i.compose && available.length) {
    if (i.story)
      return {
        name: 'generate_article',
        args: { selectedWords: available, topic: i.topic || '求职面试', level: i.level },
      };
    return { name: 'create_practice', args: { selectedWords: available, count: available.length } };
  }
  if (i.history && !i.wrong && !i.mastery && !ran('get_learning_history'))
    return { name: 'get_learning_history', args: { limit: 10 } };
  if (!steps.length && i.words.length && !i.compose) return { name: 'lookup_word', args: { words: i.words } };
}

function allowed(call: Call, i: Intent, available: string[]) {
  const subset = (words: string[]) => words.every((w) => available.includes(normalize(w)));
  switch (call.name) {
    case 'get_learning_history':
      return i.history && !i.denied && !i.compose;
    case 'get_wrong_words':
      return i.wrong && !i.denied;
    case 'get_word_mastery':
      return (i.mastery || (i.wrong && i.compose)) && !i.denied && subset(call.args.words);
    case 'lookup_word':
      return subset(call.args.words);
    case 'generate_article':
    case 'create_practice':
      return (
        i.compose &&
        (call.name !== 'generate_article' || i.story) &&
        subset(call.args.selectedWords) &&
        call.args.selectedWords.length <= i.count
      );
    case 'save_vocabulary':
      return false; // no confirmed draft in the planning phase
  }
}
export function guard(call: unknown, steps: Step[]) {
  if (!validCall(call)) throw Error('工具名称或参数不符合约定。');
  if (steps.length >= 6 || steps.some((s) => s.name === call.name)) throw Error('工具重复或超过次数上限，已停止。');
  return call;
}

/** No write capability: every read is checked against the original intent, even in model mode. */
export async function assist(
  text: string,
  storage: StorageProvider,
  dictionary: Map<string, string>,
  model?: RunModel,
  signal?: AbortSignal,
  onStep?: (s: Step) => void,
): Promise<AssistantResult> {
  const i = parseIntent(text),
    steps: Step[] = [];
  if (i.cancel) return { answer: '已取消。', steps };
  if (!validText(text, 500)) return { answer: '请输入学习需求。', steps };
  if (i.words.length > 5 || i.count > 5 || i.count < 1) return { answer: '每组可练 1–5 个词，请调整数量。', steps };
  let available = i.wrong ? [] : i.words;
  const senses = new Map<string, string>();
  const plan = (words: string[], topic = i.topic, level = i.level): Plan => ({
    words,
    topic,
    level,
    story: i.story,
    senses,
    count: i.count,
  });
  const log = (name: Call['name'], summary: string) => {
    const step = { name, summary };
    steps.push(step);
    onStep?.(step);
  };
  while (steps.length < 6) {
    signal?.throwIfAborted();
    let raw: unknown;
    if (model) {
      const { result } = await model({ kind: 'assistant', intent: text, steps: [...steps] });
      signal?.throwIfAborted();
      if (!isObject(result)) throw Error('助手返回无效。');
      if (!result.call && validText(result.reply, 600)) {
        if (steps.length && !i.compose) return { steps, answer: steps.map((s) => s.summary).join('\n') };
        if (i.wrong || i.history || i.mastery || i.compose || /已保存|已创建|已写入|已删除/.test(result.reply))
          throw Error('模型未完成所需的工具调用，无法核实结果。');
        return { answer: result.reply, steps };
      }
      raw = result.call;
    } else raw = localNext(i, steps, available);
    if (!raw) break;
    const call = guard(raw, steps);
    if (!allowed(call, i, available)) throw Error('本次请求未授权该工具或词单，已停止。');
    switch (call.name) {
      case 'get_learning_history':
        log(call.name, historySummary(storage, call.args.limit));
        break;
      case 'get_wrong_words': {
        const now = Date.now();
        const words = practicePool(storage, now)
          .filter((w) => validTarget(w.target))
          .slice(0, Math.min(call.args.limit, i.count));
        available = words.map((w) => normalize(w.target));
        for (const w of words) if (w.cardId) senses.set(normalize(w.target), w.label);
        const summary = words
          .map(
            (w) =>
              w.target +
              ' · ' +
              w.wrongCount +
              ' 轮失误 · ' +
              (w.nextReviewAt <= now ? '已到期' : '未到期') +
              ' · ' +
              (w.cardId
                ? '语境错项 · ' + w.label
                : { key: '按键错误', legacy: '原因未知', skipped: '跳过', revealed: '看过答案', whole: '整词' }[
                    wordEvidence(w).kind
                  ]),
          )
          .join('\n');
        log(call.name, summary || '暂无可用错词。');
        if (!available.length)
          return {
            steps,
            answer: '暂无可用错词。可以手选或从内置示例开始。',
            plan: i.compose ? plan([]) : undefined,
          };
        break;
      }
      case 'get_word_mastery':
        log(call.name, masterySummary(storage, call.args.words.map(normalize)));
        break;
      case 'lookup_word':
        log(
          call.name,
          call.args.words.map((w) => w + ' · ' + (dictionary.get(normalize(w)) || '四级词表未收录')).join('\n'),
        );
        break;
      case 'generate_article':
      case 'create_practice': {
        const selected = call.args.selectedWords.map(normalize);
        const task =
          call.name === 'generate_article'
            ? plan(selected, i.topic || call.args.topic, call.args.level)
            : plan(selected);
        const message =
          (i.wrong ? '找到 ' + available.length + ' 个候选错词' : '已采用指定词') +
          '，选中 ' +
          selected.length +
          ' 个。' +
          (i.count > selected.length
            ? '原需求为 ' + i.count + ' 题，可以按实际数量练习或手动补词。'
            : '请核对后生成。');
        return { steps, answer: message, plan: task };
      }
    }
    if (!i.compose && (call.name !== 'get_wrong_words' || !i.mastery)) break;
  }
  if (i.compose && !available.length)
    return { answer: '想练哪些词？可手选 1–5 个，或明确指定使用错词。', steps, plan: plan([]) };
  return { steps, answer: steps.map((s) => s.summary).join('\n') || '你想查进度、查询词义，还是用几个词组题？' };
}

export function creationCalls(p: Plan, steps: Step[]) {
  if (!validWords(p.words)) throw Error('请核对词单。');
  const calls: Call[] = [];
  if (p.story)
    calls.push({
      name: 'generate_article',
      args: { selectedWords: p.words, level: p.level, topic: p.topic || '求职面试' },
    });
  calls.push({ name: 'create_practice', args: { selectedWords: p.words, count: p.words.length } });
  if (steps.length + calls.length + 1 > 6) throw Error('本次任务超出工具上限，请精简请求。');
  return calls.map((call) => guard(call, steps));
}

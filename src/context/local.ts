import { examples, normalize, positions, sentences, tokens, validTarget, type Card } from './cards.ts';
import { locate, type Anchor, type Generated, type Target } from './contracts.ts';
import type { CustomArticle, WrongItem } from '../storage/types.ts';

// Prewritten examples are a limited offline alternative. For unfamiliar words
// we deliberately ask the learner to check the dictionary sense in the editor.
type Entry = [string, string, string, string, string, string, string, string];
const variants = new Map<string, Entry>([
  [
    'match:火柴',
    [
      '火柴',
      '比赛',
      '对手',
      'One interview question was how to start a fire with a single match.',
      '有道面试题问如何用一根火柴生火。',
      'She used a ___ to light the stove.',
      '她用一根火柴点燃炉灶。',
      'He lit the lamp with his last ___.',
    ],
  ],
  [
    'light:点燃',
    [
      '点燃',
      '轻的',
      '光亮',
      'The manager asked how I would light a fire in the rain.',
      '经理问我如何在雨中生火。',
      'Could you ___ the gas stove?',
      '你能点燃燃气灶吗？',
      'They used a dry twig to ___ the fire.',
    ],
  ],
  [
    'fine:细密的',
    [
      '细密的',
      '优质的',
      '罚款',
      'A fine drizzle began as I reached the office.',
      '我到办公室时下起了细雨。',
      'A ___ mist hung above the river.',
      '河上飘着一层细雾。',
      'The printer can draw very ___ lines.',
    ],
  ],
  [
    'hand:递给',
    [
      '递给',
      '手掌',
      '指针',
      'I was asked to hand my resume to the manager.',
      '对方让我把简历递给经理。',
      'Please ___ me the map.',
      '请把地图递给我。',
      'Can you ___ me the salt?',
    ],
  ],
  [
    'hand:手',
    [
      '手',
      '雇工',
      '递交',
      'I held my resume in my right hand.',
      '我右手拿着简历。',
      'He held the cup in his left ___.',
      '他左手拿着杯子。',
      'She put a glove on her injured ___.',
    ],
  ],
]);
const material: Record<string, Entry> = {
  apply: [
    '申请',
    '应用',
    '涂抹',
    'I decided to apply for a summer job at a small company.',
    '我决定申请一家小公司的暑期工作。',
    'You can ___ for a scholarship online.',
    '你可以在网上申请奖学金。',
    'Students must ___ for the program by May.',
  ],
  position: [
    '职位',
    '位置',
    '姿势',
    'The position required strong communication skills.',
    '这个职位要求较强的沟通能力。',
    'She accepted a teaching ___ in June.',
    '她六月接受了一个教师职位。',
    'The company has an open ___ in sales.',
  ],
  practice: [
    '练习',
    '惯例',
    '诊所',
    'I needed more practice answering difficult questions.',
    '我需要多练习如何回答难题。',
    'Daily ___ will improve your pronunciation.',
    '每天练习能改善你的发音。',
    'The young pianist needs more ___ before the concert.',
  ],
  interview: [
    '面试',
    '报道',
    '会见记者',
    'I arrived ten minutes early for my job interview.',
    '我提前十分钟到达求职面试现场。',
    'He wore a suit to his job ___.',
    '他穿着西装参加求职面试。',
    'Her second job ___ was with the manager.',
  ],
  offer: [
    '录用通知',
    '报价',
    '主动提出',
    'I hoped to get a job offer by Friday.',
    '我希望周五之前收到录用通知。',
    'He accepted a job ___ from a bank.',
    '他接受了一家银行的录用通知。',
    'The firm sent me a written job ___ yesterday.',
  ],
  receive: [
    '收到',
    '招待',
    '接纳',
    'I was told I would receive an email within a week.',
    '对方说我一周内会收到邮件。',
    'Did you ___ my letter?',
    '你收到我的信了吗？',
    'You will ___ a text message soon.',
  ],
  accommodation: [
    '住处',
    '调整',
    '妥协',
    'The company provided free accommodation for interns.',
    '公司为实习生提供免费住处。',
    'We booked our ___ near the station.',
    '我们在车站附近订了住处。',
    'Students can find cheap ___ near campus.',
  ],
  begin: [
    '开始',
    '等待',
    '结束',
    'I was ready to begin a new career.',
    '我准备好开启新的职业生涯。',
    'The class will ___ at nine.',
    '课程九点开始。',
    'The movie will ___ in five minutes.',
  ],
  affect: [
    '影响',
    '假装',
    '感动',
    'I wondered how my grades might affect the final decision.',
    '我想知道成绩会如何影响最终决定。',
    'Rain can ___ the speed of traffic.',
    '下雨会影响车速。',
    'Does sleep ___ your memory?',
  ],
  effect: [
    '影响',
    '财产',
    '实现',
    'My preparation had a positive effect on my confidence.',
    '准备工作增强了我的信心。',
    'The new rule had a positive ___ on attendance.',
    '新规定对出勤产生了积极影响。',
    'The medicine had little ___ on his pain.',
  ],
  match: [
    '相配',
    '比赛',
    '火柴',
    'My skills seemed to match the job requirements.',
    '我的技能似乎符合岗位要求。',
    'These shoes ___ your coat.',
    '这双鞋与你的外套很搭。',
    'The colors of the two walls ___ perfectly.',
  ],
  light: [
    '光亮',
    '点燃',
    '轻的',
    'Soft light came through the office window.',
    '柔和的光从办公室窗户照进来。',
    'A flash of ___ filled the sky.',
    '一道闪光照亮天空。',
    'The only ___ in the hall came from a lamp.',
  ],
  fine: [
    '不错的',
    '罚款',
    '细密的',
    'I felt fine after a short break.',
    '休息了一会儿后，我感觉不错。',
    'She felt ___ again the next day.',
    '第二天她又感觉不错了。',
    'I am feeling ___ now, thank you.',
  ],
};
export const sampleWords = ['apply', 'position', 'practice', 'interview', 'offer'];

const phrases = new Map([
  ['look forward to', '期待'],
  ['take care of', '照顾'],
  ['in front of', '在……前面'],
  ['apply for', '申请'],
  ['a few', '几个'],
  ['because of', '因为'],
  ['in order to', '为了'],
  ['as soon as', '一……就'],
  ['a little', '一点'],
  ['at least', '至少'],
  ['one by one', '逐个'],
  ['in fact', '事实上'],
]);
export interface Candidate extends Anchor {
  target: string;
  meaning: string;
  reason: string;
}
export function candidates(
  articleId: string,
  paragraph: number,
  text: string,
  dictionary: Map<string, string>,
  wrong: WrongItem[],
) {
  const pool = new Map<string, Candidate & { weight: number }>();
  for (const sentence of sentences(text)) {
    const known = examples.filter((c) => c.sentence === sentence);
    const terms = [...phrases.keys()].filter((k) => positions(sentence, k).length);
    for (const target of [...terms, ...tokens(sentence).map((t) => t.target)]) {
      if (!validTarget(target)) continue;
      const key = normalize(target);
      const example = known.find((c) => c.target === key);
      const item = wrong.find((w) => normalize(w.target) === key);
      const meaning = example
        ? example.options[example.answer]
        : phrases.get(key) || dictionary.get(key) || item?.label || '';
      if (
        !item &&
        !example &&
        !phrases.has(key) &&
        (key.length < 4 ||
          /^(with|that|from|there|were|this|have|some|they|then|into|when|what|would|could|their|been|about)$/.test(
            key,
          ))
      )
        continue;
      const weight = (item ? 8 : 0) + (example ? 4 : 0) + (phrases.has(key) ? 2 : 0) + (dictionary.has(key) ? 1 : 0);
      const offset = positions(sentence, target)[0];
      if (offset === undefined || (pool.get(key)?.weight ?? -1) >= weight) continue;
      pool.set(key, {
        articleId,
        paragraph,
        sentence,
        target,
        offset,
        meaning,
        weight,
        reason:
          [item && '错词', example && '熟词新义', phrases.has(key) && '固定搭配', dictionary.has(key) && '四级词']
            .filter(Boolean)
            .join(' · ') || '段落生词',
      });
    }
  }
  return [...pool.values()].sort((a, b) => b.weight - a.weight).slice(0, 30);
}

function exercise(group: string, input: Target, anchor: Anchor, entry?: Entry, alternate = false): Card {
  const { target, focus } = input;
  const key = group + '-' + input.id;
  const known = examples.find((c) => c.sentence === anchor.sentence && c.target === normalize(target));
  if (known) return { ...known, ...anchor, id: key, group, source: 'local', senseKey: 'local:' + key, reviews: [] };
  const meaning = entry?.[0] || input.sense || input.meaning || '';
  const others = entry
    ? entry.slice(1, 3)
    : ['改变', '机会', '谨慎的', '提高'].filter((o) => o !== meaning).slice(0, 2);
  const answer = (anchor.offset + target.length + Number(alternate)) % 3;
  others.splice(answer, 0, meaning);
  return {
    ...anchor,
    id: key,
    group,
    source: 'local',
    senseKey: 'local:' + key,
    target,
    options: others,
    answer,
    evidence: entry ? entry[3] : anchor.sentence.slice(anchor.offset, anchor.offset + target.length),
    why:
      (entry ? entry[4] : '词表候选，请核对原句中的词性和含义。') +
      (focus == null ? '' : ' 复习时留意第 ' + (focus + 1) + ' 位。'),
    gap: entry?.[5] || '',
    hintZh: entry?.[6] || '',
    reviews: entry ? [entry[7]] : [],
  };
}

export function localQuestions(group: string, selected: Candidate[]): Generated {
  return {
    issues: ['词表释义可能不适用，请逐题核对并补充判断依据。'],
    cards: selected.map((c, i) =>
      exercise(
        group,
        { id: 'q' + i, target: c.target, meaning: c.meaning },
        { articleId: c.articleId, paragraph: c.paragraph, sentence: c.sentence, offset: c.offset },
      ),
    ),
  };
}

export function localStory(group: string, selected: Target[], story = true): Generated {
  const issues: string[] = [];
  const paragraphs = story
    ? [
        {
          en: 'Last spring, I wanted to find a place where I could learn from experienced people. A friend sent me a notice from a nearby company.',
          zh: '去年春天，我想找一个能向有经验的人学习的地方。一位朋友发给我附近一家公司的招聘启事。',
        },
      ]
    : [];
  const article: CustomArticle = {
    id: 'story-' + group,
    title: story ? '第一次求职面试' : '我的词句练习',
    titleEn: story ? 'My First Interview' : '',
    author: '本地规则',
    level: 'intermediate',
    intro: story ? '求职主题 · 内置句库组合' : '按目标词整理的例句',
    paragraphs,
    createdAt: Date.now(),
  };
  const cards: Card[] = [];
  for (const t of selected) {
    const k = normalize(t.target);
    const standard = Object.prototype.hasOwnProperty.call(material, k) ? material[k] : undefined;
    const entry = t.sense && t.sense !== standard?.[0] ? variants.get(k + ':' + t.sense) : standard;
    if (!entry) issues.push(t.target + ' 缺少内置语境，已用词表提示占位，请改写例句并核对词义。');
    const en = entry?.[3] || 'I wrote the word “' + t.target + '” in my notebook.';
    paragraphs.push({ en, zh: entry?.[4] || '我把这个词写在笔记本上。' });
    const anchor = locate(article, t.target, en);
    if (anchor) cards.push(exercise(group, t, anchor, entry));
  }
  if (story)
    paragraphs.push({
      en: 'During our conversation, the manager asked me to describe a problem I had solved with a team. I spoke about a school project and explained what I had learned. On the way home, I realized that a clear example was more useful than a long list of skills.',
      zh: '交谈中，经理让我描述一个团队解决问题的例子。我讲了学校的项目和自己的收获。回家路上，我意识到一个清晰的例子比罗列一长串技能更有用。',
    });
  return { article, cards, issues };
}

export function remix(c: Card): Card {
  const options = [...c.options.slice(1), c.options[0]];
  const gap = c.reviews[0] || '';
  return {
    ...c,
    options,
    answer: (c.answer + 2) % 3,
    gap: gap || c.gap,
    hintZh: gap ? '根据句意填入表示“' + c.options[c.answer] + '”的原词。' : c.hintZh,
    reviews: gap ? c.reviews.slice(1) : c.reviews,
  };
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpenCheck, Clock3, ArrowRight } from 'lucide-react';
import { useStorage } from '../storage/StorageContext';
import { reviewSchedule, metrics, records, type Skill } from './review';
import { sources } from './cards';
import { readDraft } from '../storage/drafts';
import { report, clearReport } from './report';

export default function ContextRecords({ now }: { now: number }) {
  const storage = useStorage();
  const [, refresh] = useState(0);
  const data = storage.getLearning();
  const rows = records(data);
  const wrong = rows.filter((r) => !r.muted && (r.sense.wrong || r.spell.wrong));
  const missing = data.cards.filter((c) => !rows.some((r) => r.card.id === c.id));
  function noteExposure() {
    const latest = storage.getLearning();
    if (!latest.events.length) return;
    latest.viewed = Object.fromEntries(latest.events.map((e) => [e.cardId, Date.now()]));
    if (storage.saveLearning(latest)) refresh((k) => k + 1);
    else window.dispatchEvent(new Event('eta:storage-error'));
  }
  const scheduled = { spell: reviewSchedule(rows, 'spell'), sense: reviewSchedule(rows, 'sense') };
  const next = [...scheduled.spell, ...scheduled.sense].reduce((min, r) => Math.min(min, r.readyAt), Infinity);
  const action = (skill: Skill) => {
    const n = scheduled[skill].filter((r) => r.readyAt <= now).length;
    const draft = readDraft('context:review-' + skill, (v): v is object => !!v && typeof v === 'object');
    const text = (draft ? '继续' : '新句') + (skill === 'sense' ? '辨义' : '拼写') + (draft ? '' : ' · ' + n);
    return n || draft ? (
      <Link className="ui-control ui-control-primary" to={'/context/review?skill=' + skill}>
        {text}
      </Link>
    ) : null;
  };
  function change(id: string, remove = false) {
    const data = storage.getLearning();
    if (remove) {
      if (!confirm('删除该语境题和作答记录？内置题会保留。普通拼写进度不会改变。')) return;
      data.cards = data.cards.filter((c) => c.id !== id);
      data.events = data.events.filter((e) => e.cardId !== id);
      if (data.viewed) delete data.viewed[id];
    }
    data.muted = remove || data.muted.includes(id) ? data.muted.filter((k) => k !== id) : [...data.muted, id];
    if (storage.saveLearning(data)) refresh((k) => k + 1);
    else window.dispatchEvent(new Event('eta:storage-error'));
  }
  return (
    <section className="ui-card grid gap-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <BookOpenCheck size={18} className="text-ui-accent" />
          语境复习 · {wrong.length} 个错项
        </h2>
        <div className="flex gap-2">
          {action('spell')}
          {action('sense')}
        </div>
      </div>
      {!rows.length ? (
        <Link className="flex min-h-11 items-center gap-1 text-sm text-ui-accent" to="/context/after-twenty-years">
          从《二十年后》开始辨义与换句拼写 <ArrowRight size={15} />
        </Link>
      ) : next > now && isFinite(next) ? (
        <div className="flex items-center gap-2 rounded-xl bg-ui-accent-soft px-3 py-3 text-sm text-ui-accent">
          <Clock3 className="shrink-0" size={17} />
          {next - now < 3600000
            ? '约 ' + Math.ceil((next - now) / 60000) + ' 分钟后可做新句复习'
            : '下一次新句复习　' +
              new Date(next).toLocaleString('zh-CN', {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
        </div>
      ) : (
        <p className="text-sm text-ui-muted">
          {isFinite(next)
            ? '先做新句拼写，避免提前看到原词。辨义和拼写独立排期。'
            : '当前没有待排期的新句，可以从下方记录进入随堂练习。'}
        </p>
      )}
      {!!(rows.length + missing.length) && (
        <details
          onToggle={(e) => {
            if (e.currentTarget.open) noteExposure();
          }}
        >
          <summary className="cursor-pointer py-2 text-sm text-ui-accent">
            语境记录与已保存题 · {rows.length + missing.length}（展开会显示答案并重计间隔）
          </summary>
          <div className="divide-y divide-ui-border">
            {[...rows.map((r) => r.card), ...missing].map((c) => {
              const row = rows.find((r) => r.card.id === c.id);
              const due = (skill: Skill) => {
                const p = row![skill];
                return (
                  (p.wrong ? '错项 · ' : '') +
                  (p.due
                    ? p.due <= now
                      ? '已到期'
                      : new Date(p.due).toLocaleString()
                    : p.stage === 3
                      ? '已通过'
                      : '未测')
                );
              };
              return (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-1 py-3 text-sm">
                  <div>
                    <p>
                      <b>{c.target}</b> · {c.options[c.answer]} · {sources[c.source]}
                    </p>
                    {row && (
                      <p className="text-xs text-ui-muted">
                        {row.muted ? '已移出复习' : '辨义 ' + due('sense') + '　拼写 ' + due('spell')}
                      </p>
                    )}
                    {row?.index === -1 && <p className="text-xs text-ui-muted">暂无新句，可随堂重练</p>}
                  </div>
                  <div className="flex flex-wrap">
                    <Link className="ui-control text-ui-accent" to={'/context/' + c.articleId + '?card=' + c.id}>
                      随堂练习
                    </Link>
                    {row && (
                      <button className="ui-control" onClick={() => change(c.id)}>
                        {row.muted ? '恢复复习' : '移出复习'}
                      </button>
                    )}
                    <button className="ui-control" onClick={() => change(c.id, true)}>
                      删除
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}

export function ContextMetrics() {
  const data = useStorage().getLearning();
  const [, refresh] = useState(0);
  const summary = report(data);
  const list = summary.currentTab;
  const json = JSON.stringify(summary, null, 2);
  return (
    <section className="ui-card grid gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="font-semibold">语境复测 · 间隔至少 24 小时</h2>
        <Link className="ui-control text-ui-accent" to="/wrongbook">
          查看复习安排 <ArrowRight size={16} />
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(['sense', 'spell'] as const).map((skill) => {
          const m = metrics(data, skill);
          return (
            <div key={skill} className="rounded-xl bg-ui-subtle px-4 py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <strong>{skill === 'sense' ? '新句首次辨义' : '无提示首拼'}</strong>
                {m.scored ? (
                  <span className="font-semibold text-ui-accent">
                    {Math.round((m.right * 100) / m.scored)}% · {m.right}/{m.scored}
                  </span>
                ) : (
                  <span className="text-xs text-ui-muted">暂无数据</span>
                )}
              </div>
              <p className="mt-2 text-sm leading-6 text-ui-muted">
                {m.shown ? (
                  <>
                    有效作答 / 已展示 {m.scored}/{m.shown}
                    <br />
                    跳过 {m.skipped}　看答案 {m.revealed}　提示 {m.hinted}　异议排除 {m.excluded}
                  </>
                ) : skill === 'sense' ? (
                  '用没见过的句子，检验第一次选对词义的比例。'
                ) : (
                  '隐藏原词，记录无提示时第一次拼对的比例。'
                )}
              </p>
            </div>
          );
        })}
      </div>
      <details className="text-sm text-ui-muted">
        <summary className="cursor-pointer py-2">查看本机试用指标 · 本页签 {list.length} 个组题任务</summary>
        <p>
          进入 {list.length} · 发起 {list.filter((t) => t.attempts).length} · 有效返回{' '}
          {list.filter((t) => t.valid).length} · 已保存 {list.filter((t) => t.saved).length}
        </p>
        <p className="my-2 leading-6">
          组题阶段只保留本页签刷新前的次数、结果、耗时和可用的生成用量。完成与复测按本机题组汇总。费用未知。导出预览不含原文、词单或作答内容。
        </p>
        <pre className="max-h-52 overflow-auto rounded-xl bg-ui-subtle p-3 text-xs">{json}</pre>
        <a
          download="typeenglish-metrics.json"
          href={'data:application/json;charset=utf-8,' + encodeURIComponent(json)}
          className="ui-control text-ui-accent"
        >
          导出以上指标
        </a>
        <button
          className="ui-control"
          onClick={() => {
            clearReport();
            refresh((n) => n + 1);
          }}
        >
          清除本页签统计
        </button>
      </details>
    </section>
  );
}

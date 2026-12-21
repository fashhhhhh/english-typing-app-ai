import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCorpusOverviews } from '../services/corpusService';
import LibraryProgress from '../components/LibraryProgress';
import LibrarySelect from '../components/LibrarySelect';
import { BarChart3, CalendarCheck, Flame, Trash2, Trophy } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import ActivityHeatmap from '../components/ActivityHeatmap';
import { buildDayCounts, buildHeatmapWeeks, computeStreak } from '../services/streak';
import { useStorage } from '../storage/StorageContext';
import { formatDuration } from '../engine/stats';

function LearningStats() {
  const storage = useStorage();
  const libraries = useMemo(() => getCorpusOverviews(storage), [storage]);
  const [level, setLevel] = useState(() => storage.getSettings().defaultLevel);
  const current = libraries.find(l => l.levelId === level) ?? libraries[0];
  const progress = useMemo(() => storage.getProgress(), [storage]);
  const weak = useMemo(() => storage.getWrongBook().filter(w => w.type === 'word')
    .sort((a,b) => b.wrongCount - a.wrongCount || b.lastWrongAt - a.lastWrongAt).slice(0, 6), [storage]);
  return (
    <section className="ui-card min-w-0 p-4 text-ui-ink sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">词库覆盖率</h2>
        <LibrarySelect levels={libraries.map(l => ({ id: l.levelId, name: l.name }))} value={current.levelId} onChange={setLevel}/>
      </div>
      <LibraryProgress key={current.levelId} level={current.levelId} count={current.count}/>
      <p className="mt-4 text-xs leading-relaxed text-ui-muted">
        全部词库共掌握 {progress.filter(p => p.stage === 3).length} 词。首次独立拼对后，间隔 1 天、3 天再各拼对一次即为掌握。
      </p>
      {weak.length > 0 && <div className="mt-4 border-t border-ui-border pt-4">
        <div className="flex items-center justify-between text-sm">
          <h3 className="font-medium">容易忘记的词</h3>
          <Link to="/wrongbook" className="text-ui-accent hover:underline">打开错词本 →</Link>
        </div>
        <ul className="mt-3 flex flex-wrap gap-2">
          {weak.map(item => <li key={item.id} className="max-w-full break-words rounded-lg bg-ui-subtle px-3 py-1.5 font-mono text-sm">
            {item.target} <span className="text-xs text-ui-muted">×{item.wrongCount}</span>
          </li>)}
        </ul>
      </div>}
    </section>
  );
}

export default function StatsPage() {
  const storage = useStorage();
  const [refreshKey, setRefreshKey] = useState(0);
  const [visible, setVisible] = useState(30);

  const history = useMemo(
    () => storage.getHistory(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storage, refreshKey],
  );

  const dayCounts = useMemo(() => buildDayCounts(history), [history]);
  const streak = useMemo(() => computeStreak(dayCounts), [dayCounts]);
  const heatmapWeeks = useMemo(() => buildHeatmapWeeks(dayCounts, 16), [dayCounts]);

  const chartData = useMemo(
    () =>
      [...history]
        .slice(0, 20)
        .reverse()
        .map((r, i) => ({ name: `#${i + 1}`, wpm: r.wpm, accuracy: r.accuracy })),
    [history],
  );

  const summary = useMemo(() => {
    if (history.length === 0) return null;
    const avgWpm = Math.round(history.reduce((s, r) => s + r.wpm, 0) / history.length);
    const avgAcc =
      Math.round((history.reduce((s, r) => s + r.accuracy, 0) / history.length) * 10) / 10;
    const best = Math.max(...history.map((r) => r.wpm));
    const time = history.reduce((s,r) => s + r.durationSec, 0);
    const words = history.map(r => r.wordStats).filter(s => s !== undefined);
    const rate = (hits: number, attempts: number) => attempts ? Number((100 * hits / attempts).toFixed(1)) + '%' : '—';
    const independent = rate(words.reduce((n,s) => n + s.independent, 0), words.reduce((n,s) => n + s.tested, 0));
    const recall = rate(words.reduce((n,s) => n + s.recalled, 0), words.reduce((n,s) => n + s.reviewed, 0));
    const duration = time >= 3600 ? Math.floor(time/3600) + ' 时 ' + Math.floor(time%3600/60) + ' 分' : formatDuration(time);
    return { avgWpm, avgAcc, best, total: history.length, duration, independent, recall };
  }, [history]);

  const clearHistory = () => {
    if (
      !window.confirm(
        `确定清空全部 ${history.length} 条练习记录吗？打卡热力图与 WPM 趋势也会一并清零。`,
      )
    ) {
      return;
    }
    storage.clearHistory();
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-3 py-4 sm:gap-6 sm:px-4 sm:py-10">
      <section className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold text-ink">
            学习统计
            {streak.current > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-warning/10 px-3.5 py-1.5 text-sm font-semibold text-warning">
                <Flame size={15} />
                连续练习 {streak.current} 天
              </span>
            )}
          </h1>
          <p className="mt-1 text-sm text-muted">默写与听写按词计算，按键正确率按字符计算。旧版记录只参与打字统计。</p>
        </div>
        {history.length > 0 && (
          <button
            onClick={clearHistory}
            className="ui-control ui-control-outline"
          >
            <Trash2 size={13} />
            清空记录
          </button>
        )}
      </section>

      <LearningStats/>
      <ContextMetrics/>
      {history.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-3xl border border-dashed border-slate-300 bg-white/60 py-20 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BarChart3 size={26} />
          </span>
          <p className="font-medium text-ink">还没有打字练习记录</p>
          <p className="text-sm text-muted">完成一组单词或一篇文章后，可以在这里查看打字成绩和打卡记录。</p>
        </div>
      ) : (
        <>
          {summary && (
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: '练习次数', value: String(summary.total) },
                { label: '独立默写正确率', value: summary.independent },
                { label: '到期复习拼对率', value: summary.recall },
                { label: '有效练习时长', value: summary.duration },
              ].map(({ label, value }) => (
                <div
                  key={label}
                  className="rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm"
                >
                  <p className="text-2xl font-bold tabular-nums text-ink">{value}</p>
                  <p className="mt-0.5 text-xs text-muted">{label}</p>
                </div>
              ))}
            </section>
          )}

          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
          <section className="ui-card min-w-0 p-4 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <CalendarCheck size={16} className="text-primary" />
                每日打卡（近 16 周）
              </h2>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className="flex items-center gap-1.5 rounded-full bg-warning/10 px-3 py-1.5 font-medium text-warning">
                  <Flame size={13} />
                  连续 {streak.current} 天
                </span>
                <span className="flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 font-medium text-primary">
                  <Trophy size={13} />
                  最长 {streak.longest} 天
                </span>
                <span className="rounded-full bg-slate-100 px-3 py-1.5 font-medium text-muted">
                  累计打卡 {streak.totalDays} 天
                </span>
              </div>
            </div>
            <ActivityHeatmap weeks={heatmapWeeks} />
          </section>

          <section className="ui-card min-w-0 p-4 sm:p-6">
            <h2 className="mb-1 text-sm font-semibold text-ink">近 20 次 WPM 趋势</h2>
            <p className="mb-4 text-xs text-ui-muted">累计平均 {summary?.avgWpm} WPM · 最佳 {summary?.best} WPM · 平均按键正确率 {summary?.avgAcc}%</p>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--ui-border)" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      background: 'var(--ui-surface)',
                      color: 'var(--ui-ink)',
                      border: '1px solid var(--ui-border)',
                      fontSize: 12,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="wpm"
                    stroke="var(--ui-accent)"
                    isAnimationActive={false}
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: '#2563EB' }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          </div>
          <section className="ui-card min-w-0 overflow-hidden">
            <h2 id="practice-history-title" className="px-4 pt-4 text-sm font-semibold text-ui-ink sm:px-5">练习记录</h2>
            <div className="sm:overflow-x-auto">
              <table role="table" aria-labelledby="practice-history-title" className="block w-full text-left text-sm sm:table sm:min-w-[560px]">
                <thead className="sr-only sm:not-sr-only sm:table-header-group">
                  <tr className="border-b border-slate-100 text-xs uppercase tracking-wider text-muted">
                    <th className="px-5 py-3.5 font-medium">时间</th>
                    <th className="px-5 py-3.5 font-medium">来源</th>
                    <th className="px-5 py-3.5 font-medium">WPM</th>
                    <th className="px-5 py-3.5 font-medium">按键正确率</th>
                    <th className="px-5 py-3.5 font-medium">用时</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="block sm:table-row-group">
                  {history.slice(0, visible).map((r) => (
                    <tr
                      key={r.id}
                      role="row"
                      className="grid grid-cols-3 gap-x-2 gap-y-1 border-b border-ui-border px-4 py-3 last:border-0 sm:table-row"
                    >
                      <td role="cell" className="order-2 col-span-3 text-xs tabular-nums text-ui-muted sm:px-5 sm:py-3 sm:text-sm">
                        {new Date(r.createdAt).toLocaleString('zh-CN', {
                          month: 'numeric',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td role="cell" className="order-1 col-span-3 min-w-0 sm:px-5 sm:py-3">
                        <span className="break-words font-medium text-ui-ink [overflow-wrap:anywhere]">
                          {r.sourceName}
                        </span>
                        {r.wordStats && r.wordStats.tested > 0 && <span className="block text-xs text-ui-muted">
                          独立拼对 {r.wordStats.independent} / {r.wordStats.tested} 词
                        </span>}
                        {r.progress !== undefined && <span className="block text-xs text-ui-muted">完成 {r.progress}%</span>}
                      </td>
                      <td role="cell" className="order-3 font-semibold tabular-nums text-ui-ink sm:px-5 sm:py-3">
                        <span aria-hidden className="block text-xs font-normal text-ui-muted sm:hidden">WPM</span>
                        {r.wpm}
                      </td>
                      <td role="cell" className="order-4 tabular-nums text-ui-ink sm:px-5 sm:py-3">
                        <span aria-hidden className="block text-xs text-ui-muted sm:hidden">按键正确率</span>
                        {r.accuracy}%
                      </td>
                      <td role="cell" className="order-5 tabular-nums text-ui-ink sm:px-5 sm:py-3">
                        <span aria-hidden className="block text-xs text-ui-muted sm:hidden">用时</span>
                        {formatDuration(r.durationSec)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visible < history.length && <button onClick={() => setVisible(n => n + 30)}
                className="ui-control w-full text-ui-accent">查看更多记录</button>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
import { ContextMetrics } from '../context/ContextRecords';

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ContextRecords from '../context/ContextRecords';
import { explain, wordEvidence } from '../context/evidence';
import { BookMarked, Play, Trash2, Volume2, MessagesSquare, WandSparkles, Keyboard, ChevronDown } from 'lucide-react';
import { speakEnglish } from '../services/speech';
import { useStorage } from '../storage/StorageContext';

const DAY_MS = 24 * 60 * 60 * 1000;

function reviewLabel(ms: number) {
  if (ms <= 0) return '待复习';
  if (ms < 3600000) return Math.ceil(ms / 60000) + ' 分钟后';
  if (ms < DAY_MS) return Math.ceil(ms / 3600000) + ' 小时后';
  return Math.ceil(ms / DAY_MS) + ' 天后';
}

export default function WrongBookPage() {
  const storage = useStorage();
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now);
  const [filter, setFilter] = useState<'all' | 'due' | 'later'>('all');
  const [visible, setVisible] = useState(40);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 15_000);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
    };
  }, []);
  const [refreshKey, setRefreshKey] = useState(0);
  /** 当前展开完整释义的错词 id（释义过长被截断时，点击可查看全文） */
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const items = useMemo(
    () => storage.getWrongBook().sort((a, b) => b.wrongCount - a.wrongCount || a.nextReviewAt - b.nextReviewAt),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storage, refreshKey],
  );

  const stages = useMemo(
    () => new Map(storage.getProgress().map((p) => [p.target.toLowerCase(), p.stage])),
    [storage, refreshKey],
  );
  const dueCount = items.filter((w) => w.nextReviewAt <= now).length;
  const dueWordCount = items.filter((w) => w.type === 'word' && w.nextReviewAt <= now).length;
  const hasWords = items.some((w) => w.type === 'word');

  const filtered = items.filter(
    (w) => filter === 'all' || (filter === 'due' ? w.nextReviewAt <= now : w.nextReviewAt > now),
  );
  const removeItem = (id: string) => {
    if (!window.confirm('移出后将取消这个词的复习排期，确定继续吗？')) return;
    storage.deleteWrongItem(id);
    setRefreshKey((k) => k + 1);
  };

  const clearAll = () => {
    if (!window.confirm(`确定清空全部 ${items.length} 个错词吗？它们的复习排期也会一并删除。`)) {
      return;
    }
    storage.clearWrongBook();
    setFilter('all');
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 px-3 py-4 sm:gap-6 sm:px-5 sm:py-10">
      <header className="tool-header">
        <h1 className="page-title">
          <BookMarked size={22} />
          错词本
        </h1>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <button className="ui-control ui-control-outline" onClick={() => navigate('/studio')}>
            <WandSparkles size={16} />
            {items.length ? '针对这些词练习' : '选词练习'}
          </button>
          <button className="ui-control ui-control-outline" onClick={() => navigate('/assistant')}>
            <MessagesSquare size={16} />
            帮我组题
          </button>
        </div>
      </header>
      <ContextRecords now={now} />
      <section className="ui-card p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex gap-2 items-center font-semibold">
            <Keyboard size={18} className="text-ui-accent" />
            单词拼写 · {items.length} 个错词
          </h2>
          {items.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {dueWordCount > 0 && (
                <button
                  onClick={() => navigate('/practice?source=due')}
                  className="ui-control ui-control-primary font-semibold"
                >
                  <Play size={14} aria-hidden />
                  复习到期错词（{dueWordCount}）
                </button>
              )}
              {hasWords && (
                <button
                  onClick={() => navigate('/practice?source=wrong')}
                  className={`ui-control font-semibold ${dueWordCount > 0 ? 'ui-control-outline' : 'ui-control-primary'}`}
                >
                  练习全部错词
                </button>
              )}
            </div>
          )}
        </div>
        <p className="my-3 text-sm leading-6 text-ui-muted">
          拼错、跳过或看过答案的词，10 分钟后可复习。独立拼对后，间隔 1 天、3 天再各拼对一次即可移出。
        </p>
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="study-tabs flex flex-wrap rounded-xl bg-ui-subtle p-1" role="group" aria-label="筛选错词">
              {(
                [
                  ['all', '全部', items.length],
                  ['due', '已到期', dueCount],
                  ['later', '待到期', items.length - dueCount],
                ] as const
              ).map(([key, title, count]) => (
                <button
                  key={key}
                  className="ui-control"
                  aria-pressed={filter === key}
                  onClick={() => {
                    setFilter(key);
                    setVisible(40);
                  }}
                >
                  {title} {count}
                </button>
              ))}
            </div>
            <button onClick={clearAll} className="ui-control text-xs text-ui-error">
              <Trash2 size={14} />
              清空全部
            </button>
          </div>
        )}
        {items.length === 0 ? (
          <div className="grid justify-items-center gap-2 rounded-xl bg-ui-subtle px-3 py-6 text-center text-sm text-ui-muted">
            <p>还没有拼写错项。练完一组后，再来这里查看错因。</p>
            <button className="ui-control ui-control-primary" onClick={() => navigate('/practice')}>
              去练单词
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-ui-muted">暂无{filter === 'due' ? '已到期' : '待到期'}的错词</p>
        ) : (
          <ul className="divide-y divide-ui-border">
            {filtered.slice(0, visible).map((w) => {
              const due = w.nextReviewAt <= now;
              const stage = stages.get(w.target.toLowerCase()) ?? 0;
              return (
                <li
                  key={w.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1 py-2 sm:flex sm:gap-3 sm:py-3"
                >
                  <button
                    className="min-h-11 min-w-0 flex-1 cursor-pointer text-left"
                    onClick={() => setExpandedId((cur) => (cur === w.id ? null : w.id))}
                    aria-expanded={expandedId === w.id}
                    title={expandedId === w.id ? '点击收起' : '点击查看完整释义'}
                  >
                    <span className="flex items-center gap-2 font-mono font-semibold text-ui-ink">
                      <span className="truncate">{w.target}</span>
                      <ChevronDown
                        size={15}
                        className={'shrink-0 text-ui-muted ' + (expandedId === w.id ? 'rotate-180' : '')}
                      />
                    </span>
                    <span
                      className={`block text-xs leading-relaxed text-muted ${
                        expandedId === w.id ? '[overflow-wrap:anywhere]' : 'truncate'
                      }`}
                    >
                      {w.label || '—'}
                    </span>
                    {expandedId === w.id && (
                      <span className="block text-xs text-ui-accent">{explain(wordEvidence(w))}</span>
                    )}
                  </button>
                  <span
                    className={`col-start-1 row-start-2 w-fit shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
                      due ? 'bg-ui-accent-soft text-ui-accent' : 'bg-ui-subtle text-ui-muted'
                    }`}
                  >
                    {stage ? '已通过 ' + stage + '/3' : '待巩固 ' + w.wrongCount + ' 次'} ·{' '}
                    {reviewLabel(w.nextReviewAt - now)}
                  </span>
                  <button
                    onClick={() => speakEnglish(w.target, 0.92, undefined, storage.getSettings().phonetics === 'uk')}
                    className="ui-control ui-icon-control col-start-2 row-span-2 row-start-1"
                    aria-label="朗读"
                  >
                    <Volume2 size={15} />
                  </button>
                  <button
                    onClick={() => removeItem(w.id)}
                    className="ui-control ui-icon-control col-start-3 row-span-2 row-start-1"
                    aria-label="移出错词本"
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {visible < filtered.length && (
          <button className="ui-control w-full text-ui-accent" onClick={() => setVisible((n) => n + 40)}>
            显示更多
          </button>
        )}
      </section>
    </div>
  );
}

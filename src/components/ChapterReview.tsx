import { useState } from 'react';
import { BookOpen, RotateCcw, Volume2, X } from 'lucide-react';
import type { WordAnswer } from '../storage/types';
import { speakEnglish } from '../services/speech';

interface ChapterReviewProps {
  /** 本章的单词（含中文释义） */
  words: WordAnswer[];
  british: boolean;
  /** 标题文案 */
  title?: string;
  /** 再来一组 */
  onRestart: () => void;
  /** 收起原文，回到刚才的成绩画面 */
  onClose: () => void;
}

/** 本章原文：结算后可回看这一组练过的全部单词 */
export default function ChapterReview({
  words,
  british,
  title = '本章原文',
  onRestart,
  onClose,
}: ChapterReviewProps) {
  /** 当前展开完整释义的单词（释义过长被截断时，点击可查看全文） */
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  return (
    <section className="animate-in fade-in rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm duration-200 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookOpen size={18} />
          </span>
          <div>
            <h2 className="text-base font-semibold text-ink">{title}</h2>
            <p className="mt-0.5 text-xs text-muted">
              本组共 {words.length} 个单词 · 点喇叭可重听发音
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-xs font-medium text-muted transition-all duration-200 hover:-translate-y-0.5 hover:text-ink hover:shadow"
        >
          <X size={14} />
          返回成绩
        </button>
      </div>

      <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
        {words.map((w, i) => {
          const key = w.target;
          const expanded = expandedKey === key;
          return (
            <li
              key={key}
              className="flex items-center gap-3 rounded-2xl bg-slate-50 px-4 py-3"
            >
              <span className="w-5 shrink-0 text-right text-[11px] tabular-nums text-faint">
                {i + 1}
              </span>
              <button
                className="min-w-0 flex-1 cursor-pointer text-left"
                onClick={() => setExpandedKey((cur) => (cur === key ? null : key))}
                aria-expanded={expanded}
                title={expanded ? '点击收起' : '点击查看完整释义'}
              >
                <span className="block truncate font-mono text-sm font-semibold text-ink">
                  {w.target}
                </span>
                {w.label && (
                  <span
                    className={`mt-0.5 block text-xs leading-relaxed text-muted ${
                      expanded ? '[overflow-wrap:anywhere]' : 'truncate'
                    }`}
                  >
                    {w.label}
                  </span>
                )}
              </button>
              {!w.correct && <span className="shrink-0 rounded-lg bg-ui-error-soft px-2 py-1 text-xs text-ui-error">
                {w.outcome === 'skipped' ? '已跳过' : w.outcome === 'revealed' ? '看过答案' : '拼错'}
              </span>}
              <button
                onClick={() => speakEnglish(w.target, 0.92, undefined, british)}
                title="朗读单词"
                aria-label={`朗读 ${w.target}`}
                className="shrink-0 cursor-pointer rounded-full p-2 text-faint transition-colors hover:bg-primary/10 hover:text-primary"
              >
                <Volume2 size={15} />
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          onClick={onRestart}
          className="flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-primary/30 transition-all duration-200 hover:-translate-y-0.5 hover:bg-primary-dark active:translate-y-0"
        >
          <RotateCcw size={16} />
          再来一组
        </button>
        <p className="text-xs text-faint">换个词库或每组词数，可随时在上方工具栏调整</p>
      </div>
    </section>
  );
}

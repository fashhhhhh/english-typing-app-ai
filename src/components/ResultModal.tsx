import { BookOpen, Check, CircleAlert, RotateCcw, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { FollowStats } from '../engine/followEngine';
import type { WordAnswer } from '../storage/types';
import { maskMeaning } from '../services/corpusService';
import { summarizeAnswers } from '../engine/review';
import { Link } from 'react-router-dom';
import { explain, wordEvidence } from '../context/evidence';
import { displayChar, formatDuration, topErrors } from '../engine/stats';

interface ResultModalProps {
  stats: FollowStats;
  errorChars: Record<string, number>;
  saved: boolean;
  title: string;
  article?: boolean;
  answers?: WordAnswer[];
  extraAction?: { label: string; onClick: () => void };
  onRetrySave: () => void;
  onRestart: () => void;
  onClose: () => void;
}

function WordSummary({ answers }: { answers: WordAnswer[] }) {
  const [show, setShow] = useState(false);
  const weak = answers.filter(a => !a.correct);
  const { total, tested, independent } = summarizeAnswers(answers);
  const score = tested ? independent : total - weak.length;
  const assisted = answers.filter(a => a.tested && (a.outcome === 'guided' || a.outcome === 'follow')).length;
  const count = tested || total;
  if (!total) return <p className="my-5 text-sm text-ui-muted">尚未完成一个词，本次未计入学习统计。</p>;
  return (
    <>
      <div className="mt-5 flex flex-wrap items-baseline gap-2 tabular-nums">
        <span className="text-4xl font-semibold text-ui-accent">{score}</span>
        <span className="text-xl text-ui-muted">/ {count}</span>
        <span className="font-semibold">{tested ? '词独立拼对' : '词一次打对'}</span>
      </div>
      <div className="my-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
        {count <= 40 ? Array.from({ length: count }, (_, i) => (
          <span key={i} className={`flex-1 rounded-sm ${i < score ? 'bg-ui-accent' : 'bg-ui-border'}`}/>
        )) : <span className="w-full bg-ui-subtle"><span className="block h-full bg-ui-accent" style={{width: (score/count)*100+'%'}} /></span>}
      </div>
      {tested < total && (
        <p className="text-xs text-ui-muted">跟打或提示练习 {total - tested} 词，不计入独立默写。</p>
      )}
      {assisted > 0 && <p className="text-xs text-ui-muted">{assisted} 词使用过字母提示，未计为独立拼对。</p>}
      {weak.length > 0 && (
        <section className="mt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">待巩固的 {weak.length} 个词</h3>
            <button className="ui-control px-2 text-xs text-ui-accent" onClick={() => setShow(v => !v)}>
              {show ? '隐藏英文' : '显示英文'}
            </button>
          </div>
          <ul className="max-h-[25dvh] divide-y divide-ui-border overflow-y-auto overscroll-contain border-y border-ui-border">
            {weak.map(a => (
              <li key={a.target} className="flex min-h-12 items-center justify-between gap-3 py-2 text-sm">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  {show && <div lang="en" className="font-mono font-semibold">{a.target}</div>}
                  {show && <div className="text-xs text-ui-muted">{explain(wordEvidence(a))}</div>}
                  <div className={show ? 'text-xs text-ui-muted' : ''}>
                    {show ? a.label : maskMeaning(a.label, a.target)}
                  </div>
                </div>
                <span className={`shrink-0 rounded-lg px-2 py-1 text-xs ${a.outcome === 'wrong' ? 'bg-ui-error-soft text-ui-error' : 'bg-ui-subtle text-ui-muted'}`}>
                  {a.outcome === 'skipped' ? '已跳过' : a.outcome === 'revealed' ? '看过答案' : '拼错'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function ResultModal({
  stats, errorChars, saved, title, article, answers = [], extraAction, onRetrySave, onRestart, onClose,
}: ResultModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = dialogRef.current!;
    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('.ui-control-primary')?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  const errors = topErrors(errorChars);
  const empty = !article && !answers.length;
  const Icon = !saved || empty ? CircleAlert : Check;
  return (
    <dialog ref={dialogRef} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}
      className="word-result fixed inset-x-0 bottom-0 top-auto m-0 mx-auto max-h-[92dvh] w-full max-w-[30rem] overscroll-contain rounded-t-3xl border border-ui-border bg-ui-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ui-ink sm:inset-0 sm:m-auto sm:rounded-3xl sm:p-7">
      <header className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-ui-accent-soft text-ui-accent">
          <Icon size={22} aria-hidden />
        </span>
        <div className="flex-1">
          <h2 id={titleId} className="text-xl font-semibold tracking-tight">{title}</h2>
          {!empty && <p role="status" className={`text-xs ${saved ? 'text-ui-muted' : 'text-ui-error'}`}>
            {saved ? '本次成绩已记录' : '存储写入失败，请释放空间后重试'}
          </p>}
        </div>
        <button onClick={onClose} className="ui-control ui-icon-control" aria-label="关闭"><X size={18}/></button>
      </header>
      {article ? (
        <div className="mt-6">
          <p className="font-semibold">已完成 {stats.progress}% · {stats.correctWords} / {stats.totalWords} 段</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-ui-subtle">
            <div className="h-full bg-ui-accent" style={{ width: stats.progress + '%' }}/>
          </div>
        </div>
      ) : <WordSummary answers={answers}/>}
      {!empty && <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs tabular-nums text-ui-muted sm:text-sm">
        <span>按键正确率 {stats.totalKeystrokes ? stats.accuracy + '%' : '—'}</span>
        <span>{stats.wpm} WPM</span><span>用时 {formatDuration(stats.elapsedSec)}</span>
      </div>}
      {errors.length > 0 && <details className="mt-3 text-sm text-ui-muted">
        <summary className="cursor-pointer py-2">易错字符</summary>
        <div className="flex flex-wrap gap-2 py-1">
          {errors.map(({char, count}) => <span key={char} className="rounded-lg bg-ui-error-soft px-2 py-1 font-mono text-ui-error">{displayChar(char)} ×{count}</span>)}
        </div>
      </details>}
      <div className="mt-5 flex flex-wrap gap-2">
        {saved && answers.some(a => !a.correct) && <Link to="/studio" state={{ targets: answers.filter(a => !a.correct).map(a => a.target), fromWords: true }}
          className="ui-control ui-control-outline w-full text-ui-accent">针对这些词练习</Link>}
        {!saved ? (
          <button onClick={onRetrySave} className="ui-control ui-control-primary w-full">重试保存</button>
        ) : extraAction && (
          <button onClick={extraAction.onClick} className="ui-control ui-control-primary w-full font-semibold">
            <RotateCcw size={16} aria-hidden />{extraAction.label}
          </button>
        )}
        <button onClick={onRestart} className={`ui-control flex-1 ${extraAction || !saved ? 'ui-control-outline' : 'ui-control-primary'}`}>
          {article ? '重练本篇' : '再来一组'}
        </button>
        {!empty && <button onClick={onClose} className="ui-control ui-control-outline flex-1">
          <BookOpen size={16} aria-hidden />{article ? '查看原文' : '本组回顾'}
        </button>}
      </div>
    </dialog>
  );
}

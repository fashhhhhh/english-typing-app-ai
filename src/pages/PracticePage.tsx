import { BookMarked, Flame, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PracticeSession from './practice/PracticeSession';
import ResultModal from '../components/ResultModal';
import ChapterReview from '../components/ChapterReview';
import LibrarySelect from '../components/LibrarySelect';
import PracticeOptionsDialog, { PracticeOptions } from '../components/PracticeOptionsDialog';
import { StudyRoutes } from '../components/StudyNav';
import WordModes from '../components/WordModes';
import { FollowResult, FollowWord, isWordDraft } from '../engine/followEngine';
import { summarizeAnswers } from '../engine/review';
import { buildMixedQueue, clueMap, Coverage, getWordLevels, getWordsByLevel, LevelMeta, libraryCoverage, Question } from '../services/corpusService';
import { buildDayCounts, computeStreak } from '../services/streak';
import { useStorage } from '../storage/StorageContext';
import { discardDraft, readDraft } from '../storage/drafts';
import { genId } from '../storage/localProvider';
import { AppSettings, WORD_MODES, WordMode } from '../storage/types';

const BATCH = 20;
const toWords = (items: Question[]): FollowWord[] =>
  items.map(({ target, label, review, clue }) => ({ word: target, label, review, clue }));

export default function PracticePage() {
  const storage = useStorage();
  const [params] = useSearchParams();
  const levels = useMemo(() => getWordLevels(storage), [storage]);
  const settings = storage.getSettings();
  const requested = params.get('level') || settings.defaultLevel;
  const level = levels.find(l => l.id === requested) ?? levels.find(l => l.id === 'cet4')!;
  const source = params.get('source');
  const scope = source === 'due' || source === 'wrong' ? source : source === 'review' ? 'review-' + level.id : level.id;
  const draftId = 'words:' + scope;
  return <PracticeRound key={draftId} {...{ draftId, scope, levels, level, settings }} />;
}

function PracticeRound({ draftId, scope, levels, level, settings }: {
  draftId: string; scope: string; levels: LevelMeta[]; level: LevelMeta; settings: AppSettings;
}) {
  const storage = useStorage();
  const navigate = useNavigate();
  const libraryReview = scope === 'review-' + level.id;
  const special = scope === 'wrong' || scope === 'due' || libraryReview;
  const name = libraryReview ? level.name + ' · 复习' : scope === 'due' ? '到期复习' : special ? '错词专项' : level.name;
  const [draft, setDraft] = useState(() => readDraft(draftId, isWordDraft));
  const [mode, setMode] = useState<WordMode>(draft?.mode ?? (special ? 'dictation' : settings.defaultMode));
  const [options, setOptions] = useState<PracticeOptions>({
    sound: settings.sound, autoSpeak: settings.autoSpeak, chapterSize: settings.chapterSize,
    infinite: !special && (draft?.infinite ?? settings.infinite),
  });
  const [round, setRound] = useState(0);
  const [subset, setSubset] = useState<FollowWord[] | null>(null);
  const retryOnly = Boolean(subset || draft?.retryOnly);
  const { autoSpeak, sound, chapterSize } = options;
  const infinite = !retryOnly && !special && options.infinite;
  const [words, setWords] = useState<FollowWord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [result, setResult] = useState<{ data: FollowResult; saved: boolean; id: string } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const started = useRef(false);
  const onStarted = useCallback(() => { started.current = true; }, []);
  const streakDays = useMemo(() => computeStreak(buildDayCounts(storage.getHistory())).current, [storage, result]);
  const reviewCount = words.filter(w => w.review).length;
  const [coverage, setCoverage] = useState<Coverage>();
  useEffect(() => {
    if (special || result || loading) return;
    let active = true;
    libraryCoverage(level.id, storage).then(value => {
      if (active) setCoverage(value);
    }).catch(() => { if (active) setCoverage(undefined); });
    return () => { active = false; };
  }, [level.id, storage, special, result, loading]);

  const generate = useCallback(async (count: number, exclude?: Set<string>) =>
    toWords(await buildMixedQueue('word', level.id, storage, count, exclude)), [storage, level.id]);
  const fetchMore = useCallback((exclude: Set<string>) => generate(BATCH, exclude), [generate]);

  useEffect(() => {
    let cancelled = false;
    if (round) discardDraft(draftId);
    const load = async () => {
      if (draft) return draft.words;
      if (subset) return subset;
      if (!special) return generate(infinite ? BATCH : chapterSize);
      if (libraryReview) {
        const pool = await getWordsByLevel(level.id, storage);
        const progress = new Map(storage.getProgress().map(p => [p.target.toLowerCase(), p.due]));
        const clues = clueMap(pool);
        return pool.filter(([word]) => (progress.get(word.toLowerCase()) ?? Infinity) <= Date.now())
          .map(([word, label]) => ({ word, label, review: true, clue: clues.get(word.toLowerCase()) }));
      }
      const items = storage.getWrongBook()
        .filter(w => w.type === 'word' && (scope !== 'due' || w.nextReviewAt <= Date.now()))
        .sort((a,b) => a.nextReviewAt - b.nextReviewAt || b.wrongCount - a.wrongCount);
      const pool = await getWordsByLevel(level.id, storage).catch(() => []);
      const clues = clueMap([...pool, ...items.map(w => [w.target, w.label] as [string,string])]);
      return items.map(w => ({ word: w.target, label: w.label, review: w.nextReviewAt <= Date.now(), clue: clues.get(w.target.toLowerCase()) }));
    };
    setLoading(true);
    setLoadFailed(false);
    load().then(next => {
      if (!cancelled) { setWords(next); setLoading(false); }
    }).catch(() => {
      if (!cancelled) { setLoadFailed(true); setLoading(false); }
    });
    return () => { cancelled = true; };
  }, [round, storage, draftId, draft, scope, level.id, special, subset, generate, infinite, chapterSize, libraryReview]);

  const handleComplete = (data: FollowResult, id = genId()) => {
    const { stats, errorChars } = data;
    const answers = data.answers.map(a => ({ ...a, mistake: data.mistakes.get(a.target) }));
    const modeLabel = data.modes.map(m => WORD_MODES[m]).join(' + ');
    const saved = answers.length === 0 || storage.addRecord({
      id, mode: 'word', level: level.id,
      sourceName: [name, retryOnly && '重练', modeLabel, infinite && '无限', !infinite && !data.reachedEnd && '提前结束'].filter(Boolean).join(' · '),
      wpm: stats.wpm, accuracy: stats.accuracy, durationSec: stats.elapsedSec,
      wordStats: summarizeAnswers(answers), errorChars, createdAt: Date.now(),
    }, answers);
    if (saved) discardDraft(draftId);
    started.current = false;
    setResult({ data: { ...data, answers }, saved, id });
    setShowOriginal(false);
    setDismissed(false);
  };

  const canReset = () => {
    if (result && !result.saved) return window.confirm('成绩未保存，确定放弃本次成绩吗？');
    return !started.current || window.confirm('当前练习尚未结算，确定放弃进度并开始新一组吗？');
  };
  const restart = (next: FollowWord[] | null = null) => {
    if (!canReset()) return false;
    started.current = false;
    setDraft(undefined);
    setResult(null);
    setSubset(next);
    setLoading(true);
    setShowOriginal(false);
    setDismissed(false);
    if (next) setMode('dictation');
    else {
      if (retryOnly) setMode(special ? 'dictation' : storage.getSettings().defaultMode);
      setOptions(prev => ({ ...prev, infinite: !special && storage.getSettings().infinite }));
    }
    setRound(r => r + 1);
    return true;
  };
  const persist = (patch: Partial<AppSettings>) => storage.saveSettings({ ...storage.getSettings(), ...patch });
  const saveOptions = (next: PracticeOptions) => {
    const reset = next.chapterSize !== chapterSize || next.infinite !== options.infinite;
    if (reset && !restart()) return;
    setOptions(next);
    persist(special || retryOnly ? { sound: next.sound, autoSpeak: next.autoSpeak } : next);
  };
  const report = result?.data;
  const weak = report?.answers.filter(a => !a.correct) ?? [];
  const practiceAgain = weak.length ? weak : report?.answers.filter(a => a.outcome !== 'independent') ?? [];
  const title = !infinite && report && !report.reachedEnd ? '提前结束' : retryOnly ? '重练结束'
    : infinite ? '本轮结束' : mode === 'dictation' ? '默写结束' : '本组结束';

  return (
    <div className="practice-page mx-auto flex max-w-[66rem] flex-col gap-3 px-3 py-4 sm:gap-6 sm:px-8 sm:py-9 lg:px-12">
      <header className="practice-page-controls flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
        <h1 className="hidden text-2xl font-semibold tracking-tight text-ui-ink md:block">
          {retryOnly ? '本组重练' : special ? '单词复习' : '单词练习'}
        </h1>
        {special ? (
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex min-w-0 items-center gap-1 text-sm text-ui-muted">
              <BookMarked size={16} className="shrink-0"/><span className="truncate">{name} · {words.length} 词</span>
            </span>
            <button onClick={() => navigate(libraryReview ? '/corpus' : '/practice')} className="ui-control ui-control-outline">退出专项</button>
          </div>
        ) : (
          <div className="min-w-0 max-w-[46%] sm:max-w-xs">
            <LibrarySelect levels={levels} value={level.id} onChange={id => {
              persist({ defaultLevel: id });
              navigate('/practice?level=' + encodeURIComponent(id));
            }} />
          </div>
        )}
        <div className="ml-auto flex items-center gap-2">
          <PracticeOptionsDialog settings={options} fixedSize={special || retryOnly}
            dictation={mode !== 'follow'} onSave={saveOptions} />
          <button onClick={() => restart()} className="ui-control ui-control-primary">
            <RefreshCw size={15} aria-hidden />{infinite ? '换一批' : special ? '重新开始' : '下一组'}
          </button>
        </div>
      </header>

      <div className="practice-page-controls practice-toolbar flex flex-wrap items-center justify-between gap-2">
        <WordModes value={mode} onChange={next => {
          setMode(next);
          if (!special && !retryOnly) persist({ defaultMode: next });
        }} />
        <div className="ml-auto hidden items-center gap-3 sm:flex">
          {!special && coverage && (
            <Link to="/stats" className={`min-w-0 text-xs tabular-nums text-ui-muted hover:text-ui-accent ${streakDays ? 'hidden xl:block' : ''}`}>
              <span>已接触 {coverage.seen} / {coverage.total}</span>
              <span className="ml-3 hidden text-ui-success sm:inline">已掌握 {coverage.mastered}</span>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ui-border">
                <div className="h-full bg-ui-accent" style={{width: (coverage.total ? coverage.seen / coverage.total * 100 : 0) + '%'}} />
              </div>
            </Link>
          )}
          {streakDays > 0 && (
            <span className="flex items-center gap-1.5 rounded-lg bg-ui-accent-soft px-2.5 py-1.5 text-xs font-semibold text-ui-accent">
              <Flame size={14} aria-hidden />连续练习 {streakDays} 天
            </span>
          )}
        </div>
      </div>

      {(!special && reviewCount > 0 || retryOnly) && !loading && !showOriginal && (
        <p className="practice-page-controls text-xs text-ui-muted sm:text-sm">
          {retryOnly ? '本组重练 · 本次拼对仍会保留后续复习' : `本组包含 ${reviewCount} 个到期词，默写或听写拼对可推进复习进度`}
        </p>
      )}
      {loading ? (
        <p className="ui-card py-24 text-center text-sm text-ui-muted" role="status">正在加载词库…</p>
      ) : loadFailed ? (
        <div className="ui-card flex flex-col items-center gap-3 py-20" role="alert">
          词库加载失败，请重试。
          <button onClick={() => window.location.reload()} className="ui-control ui-control-primary">重新加载</button>
        </div>
      ) : words.length === 0 ? (
        <div className="ui-card flex flex-col items-center gap-3 px-4 py-20 text-center text-ui-muted">
          {libraryReview || scope === 'due' ? '当前没有到期词。' : special ? '错词本是空的。' : '词库中暂无可练习的单词。'}
          <button onClick={() => navigate(special && !libraryReview ? '/wrongbook' : '/corpus')} className="ui-control ui-control-primary">
            {special && !libraryReview ? '返回错词本' : '管理词库'}
          </button>
        </div>
      ) : (
        <>
          <div className={showOriginal ? 'hidden' : ''}>
            <PracticeSession
              key={round} words={words} mode={mode} preferences={settings} draft={draft} draftId={draftId}
              retryOnly={retryOnly} onStarted={onStarted} frozen={!!result}
              infinite={infinite} sound={sound} autoSpeak={autoSpeak}
              fetchMore={infinite ? fetchMore : undefined}
              onComplete={handleComplete}
            />
          </div>
          {!showOriginal && !special && !retryOnly && !result && <StudyRoutes />}
          {showOriginal && report && (
            <ChapterReview title="本组回顾" words={report.answers} british={settings.phonetics === 'uk'}
              onRestart={() => restart()} onClose={() => { setDismissed(false); setShowOriginal(false); }} />
          )}
        </>
      )}
      {result && !dismissed && (
        <ResultModal
          title={title} stats={result.data.stats} errorChars={result.data.errorChars}
          answers={result.data.answers} saved={result.saved}
          onRetrySave={() => handleComplete(result.data, result.id)}
          extraAction={practiceAgain.length ? {
            label: weak.length ? `只默写这 ${weak.length} 个词` : `默写本组 ${practiceAgain.length} 词`,
            onClick: () => restart(practiceAgain.map(a => ({ word: a.target, label: a.label, clue: a.clue, review: a.correct && a.review }))),
          } : undefined}
          onRestart={() => restart()}
          onClose={() => {
            if (!result.data.answers.length) { restart(); return; }
            setDismissed(true);
            setShowOriginal(true);
          }}
        />
      )}
    </div>
  );
}

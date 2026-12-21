import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ArticleSession from './article/ArticleSession';
import ResultModal from '../components/ResultModal';
import ArticleReview from '../components/ArticleReview';
import { ArticleSnapshot } from '../engine/articleEngine';
import {
  ArticleData,
  articleLevelName,
  loadArticle,
} from '../services/articleService';
import { useStorage } from '../storage/StorageContext';
import { genId } from '../storage/localProvider';
import { discardDraft } from '../storage/drafts';

export default function ArticlePracticePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const storage = useStorage();
  const settings = storage.getSettings();
  const draftId = 'article:' + id;

  const [article, setArticle] = useState<ArticleData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<{ snapshot: ArticleSnapshot; saved: boolean } | null>(null);
  const [dismissed, setDismissed] = useState(false);
  /** 结算后是否正在回看"全文" */
  const [showOriginal, setShowOriginal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadFailed(false);
    setResult(null);
    setShowOriginal(false);
    loadArticle(id ?? '', storage)
      .then((data) => {
        if (cancelled) return;
        setArticle(data);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setLoadFailed(true);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id, storage]);

  const handleComplete = useCallback(
    (snapshot: ArticleSnapshot) => {
      if (!article) return;
      const saved = storage.addRecord({
        id: genId(),
        mode: 'article',
        sourceName: `文章 · ${article.titleZh}${snapshot.stats.progress < 100 ? ' · 提前结束' : ''}`,
        progress: snapshot.stats.progress,
        level: article.level,
        wpm: snapshot.stats.wpm,
        accuracy: snapshot.stats.accuracy,
        durationSec: snapshot.stats.elapsedSec,
        errorChars: snapshot.errorChars,
        createdAt: Date.now(),
      });
      if (saved) discardDraft(draftId);
      setDismissed(false);
      setResult({ snapshot, saved });
    },
    [storage, article, draftId],
  );

  const restart = () => {
    if (result && !result.saved && !window.confirm('成绩未保存，确定放弃本次成绩吗？')) return;
    setShowOriginal(false);
    setDismissed(false);
    setResult(null);
    discardDraft(draftId);
    setRound(r => r + 1);
  };

  if (loading || (!loadFailed && article && article.id !== id)) {
    return (
      <div className="flex flex-col items-center gap-3 py-32 text-muted">
        <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-slate-200 border-t-primary" />
        <p className="text-sm">正在加载文章…</p>
      </div>
    );
  }

  if (loadFailed || !article) {
    return (
      <div className="flex flex-col items-center gap-3 py-32 text-center">
        <p role="status" className="text-ui-muted">{loadFailed ? '文章加载失败，请重新加载。' : '没有找到这篇文章。'}</p>
        {loadFailed && (
          <button onClick={() => window.location.reload()} className="ui-control ui-control-primary px-5">重新加载</button>
        )}
        <Link
          to="/articles"
          className="ui-control ui-control-outline px-5"
        >
          返回文章库
        </Link>
      </div>
    );
  }

  return (
    <div className="article-page mx-auto flex max-w-4xl flex-col gap-3 px-3 py-4 sm:gap-5 sm:px-5 sm:py-8">
      <header className="article-page-context flex min-w-0 items-start gap-3">
        <button
          onClick={() => navigate('/articles')}
          title="返回文章库"
          aria-label="返回文章库"
          className="ui-control ui-control-outline ui-icon-control"
        >
          <ArrowLeft size={16} aria-hidden />
        </button>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-ui-ink sm:text-2xl">{article.titleZh}</h1>
          <p lang="en" className="mt-0.5 break-words font-mono text-sm text-ui-muted">{article.title}</p>
          <p className="mt-1 text-xs text-ui-muted">
            {article.author} · {articleLevelName(article.level)} · {article.paragraphCount} 段 · {article.wordCount} 词
          </p>
        </div>
      </header>

      {article.intro && (
        <>
          <details className="article-page-context rounded-xl border border-ui-border bg-ui-surface px-3 text-sm text-ui-muted sm:hidden">
            <summary className="min-h-11 cursor-pointer py-3 font-medium">文章简介</summary>
            <p className="pb-3 leading-relaxed">{article.intro}</p>
          </details>
          <p className="article-page-context hidden rounded-2xl bg-ui-subtle px-5 py-3.5 text-sm leading-relaxed text-ui-muted sm:block">{article.intro}</p>
        </>
      )}

      <div className={showOriginal ? 'hidden' : ''}>
        <ArticleSession
          key={`${article.id}-${round}`}
          paragraphs={article.paragraphs}
          draftId={draftId}
          immersive={settings.immersive}
          sound={settings.sound}
          autoSpeak={settings.autoSpeak}
          defaultShowZh={settings.articleShowZh}
          frozen={result !== null}
          onComplete={handleComplete}
        />
      </div>

      {/* 全文：结算后通读原文与中文对照 */}
      {showOriginal && (
        <ArticleReview
          titleZh={article.titleZh}
          title={article.title}
          author={article.author}
          paragraphs={article.paragraphs}
          onRestart={restart}
          onClose={() => { setShowOriginal(false); setDismissed(false); }}
        />
      )}

      {result && !dismissed && (
        <ResultModal
          title={result.snapshot.stats.progress === 100 ? '文章完成' : '提前结束'}
          onRetrySave={() => handleComplete(result.snapshot)}
          article
          stats={result.snapshot.stats}
          errorChars={result.snapshot.errorChars}
          saved={result.saved}
          onRestart={restart}
          onClose={() => {
            setDismissed(true);
            setShowOriginal(true);
          }}
        />
      )}
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ContextLinks } from '../context/Editor';
import { Clock, FileText, Keyboard, Library, MoonStar, PawPrint, Search, Trees, X } from 'lucide-react';
import { ARTICLE_LEVELS, articleLevelName, estimateMinutes, getAllArticles } from '../services/articleService';
import { useStorage } from '../storage/StorageContext';
import { readDraft } from '../storage/drafts';
import { isArticleDraft } from '../engine/articleEngine';

function ResumeHint({ id }: { id: string }) {
  const [paragraph, setParagraph] = useState(0);
  useEffect(() => {
    const draft = readDraft('article:' + id, isArticleDraft);
    setParagraph(draft ? draft.index + 1 : 0);
  }, [id]);
  return paragraph ? <span className="font-medium text-ui-accent">继续第 {paragraph} 段</span> : null;
}

export default function ArticleListPage() {
  const storage = useStorage();
  const [level, setLevel] = useState('all');
  const [query, setQuery] = useState('');
  const library = useMemo(() => getAllArticles(storage), [storage]);
  const name = query.trim().toLowerCase();
  const articles = library.filter(
    (a) =>
      (level === 'all' || a.level === level) &&
      [a.titleZh, a.title, a.author].some((s) => s.toLowerCase().includes(name)),
  );

  return (
    <div className="reading-list">
      <header className="tool-header">
        <h1 className="page-title">文章练习</h1>
        <span className="text-sm text-ui-muted" role="status">
          共 {articles.length} 篇文章
        </span>
        <Link to="/article-library" className="ui-control ui-control-outline">
          <Library size={16} />
          管理文章
        </Link>
      </header>
      <div className="article-tools">
        <div className="study-tabs flex rounded-xl bg-ui-subtle p-1" role="group" aria-label="难度">
          {[{ id: 'all', name: '全部' }, ...ARTICLE_LEVELS].map((l) => (
            <button key={l.id} className="ui-control" aria-pressed={l.id === level} onClick={() => setLevel(l.id)}>
              {l.name}
            </button>
          ))}
        </div>
        <div className="relative flex items-center">
          <Search size={17} className="absolute left-3 text-ui-muted" />
          <input
            className="study-input mt-0 pl-10 pr-11"
            aria-label="搜索文章"
            value={query}
            placeholder="搜中英文标题或作者"
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button
              className="ui-control ui-icon-control absolute right-0"
              aria-label="清除搜索"
              onClick={() => setQuery('')}
            >
              <X size={17} />
            </button>
          )}
        </div>
      </div>
      <section className="grid gap-4">
        {articles.map((a) => {
          const Cover = a.custom
            ? FileText
            : a.level === 'basic'
              ? PawPrint
              : a.level === 'advanced'
                ? Trees
                : MoonStar;
          return (
            <article key={a.id} className="ui-card reading-row">
              <div className={'reading-cover ' + a.level} aria-hidden>
                <Cover size={33} strokeWidth={1.6} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-ui-muted">
                  <span className="rounded-lg bg-ui-accent-soft px-2 py-1 font-medium text-ui-accent">
                    {articleLevelName(a.level)}
                  </span>
                  {a.custom && <span>自定义</span>}
                  <span>{a.wordCount} 词</span>
                  <span>{a.paragraphCount} 段</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock size={13} />约 {estimateMinutes(a.wordCount)} 分钟
                  </span>
                </div>
                <h2 className="mt-2 text-lg font-semibold">
                  <Link to={'/articles/' + a.id}>{a.titleZh}</Link>
                  {a.titleZh !== a.title && (
                    <span className="ml-2 font-serif text-base font-normal text-ui-muted">{a.title}</span>
                  )}
                </h2>
                <p className="mt-1 text-xs text-ui-muted">
                  {a.author} · {a.source}
                </p>
                {a.intro && <p className="mt-2 text-sm leading-6 text-ui-muted">{a.intro}</p>}
              </div>
              <ContextLinks
                id={a.id}
                follow={
                  <Link to={'/articles/' + a.id} className="ui-control ui-control-outline">
                    <Keyboard size={16} />
                    文章跟打 <ResumeHint id={a.id} />
                  </Link>
                }
              />
            </article>
          );
        })}
      </section>
      {!articles.length && (
        <div className="ui-card grid justify-items-center gap-3 px-4 py-10 text-ui-muted">
          <Search size={25} />
          <p>没有找到符合条件的文章</p>
          <button
            className="ui-control text-ui-accent"
            onClick={() => {
              setQuery('');
              setLevel('all');
            }}
          >
            显示全部文章
          </button>
        </div>
      )}
    </div>
  );
}

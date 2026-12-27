import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import MobileNav from './components/MobileNav';
import PracticePage from './pages/PracticePage';
import { onSettingsChanged } from './services/settingsBus';
import { useStorage } from './storage/StorageContext';

const ArticleListPage = lazy(() => import('./pages/ArticleListPage'));
const ContextPage = lazy(() => import('./pages/ContextPage'));
const ArticleCorpusPage = lazy(() => import('./pages/ArticleCorpusPage'));
const ArticlePracticePage = lazy(() => import('./pages/ArticlePracticePage'));
const CorpusPage = lazy(() => import('./pages/CorpusPage'));
const WrongBookPage = lazy(() => import('./pages/WrongBookPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
// 统计页含 recharts，体积较大，按需加载
const StatsPage = lazy(() => import('./pages/StatsPage'));
const StudioPage = lazy(() => import('./pages/StudioPage'));
const AssistantPage = lazy(() => import('./pages/AssistantPage'));

function AppShell() {
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (navigation !== 'POP') window.scrollTo(0, 0);
  }, [pathname, navigation]);
  const storage = useStorage();
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    const warn = () => setStorageError(true);
    window.addEventListener('eta:storage-error', warn);
    return () => window.removeEventListener('eta:storage-error', warn);
  }, []);

  // 应用主题：白天 / 夜晚 / 跟随系统
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const theme = storage.getSettings().theme;
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    };
    apply();
    const off = onSettingsChanged(apply);
    media.addEventListener('change', apply);
    return () => {
      off();
      media.removeEventListener('change', apply);
    };
  }, [storage]);

  return (
    <div className="app-view flex min-h-screen bg-ui-canvas">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileNav />
        <main className="app-main min-w-0 flex-1">
          {storageError && (
            <div role="alert" className="flex items-center justify-center gap-3 bg-ui-error-soft px-4 py-2 text-sm text-ui-error">
              未能保存本次更改，请检查浏览器存储空间并导出备份。
              <button className="ui-control" onClick={() => setStorageError(false)}>知道了</button>
            </div>
          )}
          <Suspense fallback={<p role="status" className="py-32 text-center text-sm text-ui-muted">正在加载…</p>}>
            <Routes>
              <Route path="/" element={<Navigate to="/practice" replace />} />
              <Route path="/practice" element={<PracticePage />} />
              <Route path="/articles" element={<ArticleListPage />} />
              <Route path="/context/:id" element={<ContextPage />} />
              <Route path="/studio" element={<StudioPage />} />
              <Route path="/assistant" element={<AssistantPage />} />
              <Route path="/article-library" element={<ArticleCorpusPage />} />
              <Route path="/articles/:id" element={<ArticlePracticePage />} />
              <Route path="/corpus" element={<CorpusPage />} />
              <Route path="/wrongbook" element={<WrongBookPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/stats" element={<StatsPage />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <AppShell />
    </HashRouter>
  );
}

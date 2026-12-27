import ApiKey from '../context/ApiKey';
import { useMemo, useRef, useState } from 'react';
import {
  Check,
  KeyRound,
  Database,
  Download,
  Eye,
  Keyboard,
  Monitor,
  Moon,
  Palette,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import LibrarySelect from '../components/LibrarySelect';
import Switch from '../components/Switch';
import { backupSizeKb, downloadBackup, readFileAsText } from '../services/backup';
import { getWordLevels } from '../services/corpusService';
import WordModes from '../components/WordModes';
import license from '../data/ipa-license.txt?raw';
import { useStorage } from '../storage/StorageContext';
import { AppSettings, ThemeMode } from '../storage/types';

const THEMES: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: '白天', icon: Sun },
  { id: 'dark', label: '夜晚', icon: Moon },
  { id: 'system', label: '跟随系统', icon: Monitor },
];

function Row({
  title,
  desc,
  children,
}: {
  title: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4">
      <div className="min-w-0 flex-[1_1_12rem]">
        <p className="text-sm font-medium text-ink">{title}</p>
        {desc && <p className="mt-0.5 text-xs text-muted">{desc}</p>}
      </div>
      <div className="max-w-full shrink-0">{children}</div>
    </div>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Sun;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="ui-card p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <Icon size={17} className="text-ui-accent" />
        {title}
      </h2>
      <div className="mt-3 divide-y divide-ui-border">{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const storage = useStorage();
  const levels = useMemo(() => getWordLevels(storage), [storage]);
  const tabs = ['通用', '练习偏好', '数据管理'] as const;
  const [tab, setTab] = useState<typeof tabs[number]>('通用');
  const [settings, setSettings] = useState<AppSettings>(() => storage.getSettings());
  const [sizeInput, setSizeInput] = useState(() => String(settings.chapterSize));
  const [refreshKey, setRefreshKey] = useState(0);
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const update = (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    if (storage.saveSettings(next)) setSettings(next);
  };

  const applySize = (raw: string) => {
    setSizeInput(raw);
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 1 && n <= 100) update({ chapterSize: Math.round(n) });
  };

  const counts = useMemo(() => {
    if (tab !== '数据管理') return null;
    return {
      size: backupSizeKb(storage),
      history: storage.getHistory().length,
      wrong: storage.getWrongBook().length,
      corpora: storage.getCustomCorpora().length,
      articles: storage.getCustomArticles().length,
      progress: storage.getProgress().length,
    };
  }, [storage, refreshKey, tab]);

  const clearHistory = () => {
    if (!window.confirm('确定清空全部练习记录吗？打卡和成绩将清零，单词掌握度和错词本保留。')) return;
    storage.clearHistory();
    setRefreshKey((k) => k + 1);
  };

  const clearWrongBook = () => {
    if (!window.confirm('确定清空错词本吗？')) return;
    storage.clearWrongBook();
    setRefreshKey((k) => k + 1);
  };

  const handleExport = () => {
    const name = downloadBackup(storage);
    setBackupMsg({ ok: true, text: `已导出备份：${name}` });
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    if (!window.confirm('导入将覆盖备份中包含的数据和设置，并清除本机草稿。旧备份缺少的语境数据将保留，原文变动时可查看快照。确定继续吗？')) {
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    try {
      const text = await readFileAsText(file);
      const result = storage.restoreBackup(text);
      if (!result.ok) {
        setBackupMsg({ ok: false, text: result.error ?? '导入失败' });
      } else {
        setBackupMsg({ ok: true, text: '导入成功，正在刷新…' });
        window.setTimeout(() => window.location.reload(), 600);
      }
    } catch (error) {
      setBackupMsg({ ok: false, text: error instanceof Error ? error.message : '导入失败' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4 px-3 py-4 sm:gap-5 sm:px-7 sm:py-9">
      <header className="tool-header max-md:sr-only">
        <h1 className="page-title">设置</h1>
      </header>
      <div role="group" aria-label="设置分类" className="study-tabs grid grid-cols-3 rounded-xl bg-ui-subtle p-1 sm:self-start">
        {tabs.map(name => (
          <button key={name} className="ui-control rounded-lg px-1 sm:px-5" aria-pressed={tab === name}
            onClick={() => setTab(name)}>{name}</button>
        ))}
      </div>

      {tab === '通用' && <>
        <Section icon={KeyRound} title="AI 密钥">
          <ApiKey />
        </Section>
        <Section icon={Palette} title="外观">
          <Row title="主题" desc="夜晚模式降低亮度，适合夜间练习">
            <div className="study-tabs flex rounded-xl bg-ui-subtle p-1">
              {THEMES.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  onClick={() => update({ theme: id })}
                  aria-pressed={settings.theme === id}
                  className="ui-control gap-1 whitespace-nowrap rounded-lg px-2 text-xs sm:px-3.5 sm:text-sm"
                >
                  <Icon size={14} />
                  {label}
                </button>
              ))}
            </div>
          </Row>
        </Section>
      </>}
      {tab === '练习偏好' && <>
        <Section icon={Keyboard} title="练习偏好">
          <Row title="默认词库" desc="打开练习页时默认使用的词库">
            <LibrarySelect
              levels={levels}
              value={settings.defaultLevel}
              onChange={(id) => update({ defaultLevel: id })}
            />
          </Row>
          <Row title="默认输入方式" desc="缺字与首字母模式也需要输入完整单词">
            <WordModes value={settings.defaultMode} onChange={defaultMode => update({ defaultMode })}/>
          </Row>
          <Row title="沉浸模式" desc="输入时淡化导航、工具栏和统计，悬停或暂停时恢复">
            <Switch checked={settings.immersive} onChange={immersive => update({ immersive })} label="沉浸模式" />
          </Row>
          <Row title="输入错误后" desc="同一词错满 4 次会自动跳过，加入待巩固">
            <div className="flex gap-1 rounded-xl bg-ui-subtle p-1">
              {(['word', 'letter'] as const).map(correction => (
                <button key={correction} className="ui-control text-xs" aria-pressed={settings.correction === correction}
                  onClick={() => update({ correction })}>{correction === 'word' ? '整词重打' : '原位改正'}</button>
              ))}
            </div>
          </Row>
          <Row title="每组词数" desc="每组 1–100 词，可提前结算">
            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5">
              <input
                type="number"
                min={1}
                max={100}
                value={sizeInput}
                disabled={settings.infinite}
                onChange={(e) => applySize(e.target.value)}
                onBlur={() => setSizeInput(String(settings.chapterSize))}
                aria-label="每组词数"
                className={`w-16 rounded-lg border border-slate-200 px-2 py-1 text-center text-sm outline-none transition-all ${
                  settings.infinite
                    ? 'cursor-not-allowed bg-slate-100 text-faint'
                    : 'bg-white text-ink focus:border-primary focus:ring-2 focus:ring-primary/20'
                }`}
              />
              <span className="text-xs text-muted">词</span>
            </div>
          </Row>
          <Row title="无限练习" desc="不设词数上限，随时结算">
            <Switch
              checked={settings.infinite}
              onChange={(v) => update({ infinite: v })}
              label="无限练习"
            />
          </Row>
        </Section>

        <Section icon={Eye} title="显示与声音">
          <Row title="英语音标" desc="跟打或查看答案时显示可用的音标，选择英式时优先用英音朗读单词">
            <select value={settings.phonetics} aria-label="英语音标"
              className="ui-control ui-control-outline"
              onChange={event => update({ phonetics: event.target.value as AppSettings['phonetics'] })}>
              <option value="us">美式</option><option value="uk">英式</option>
              <option value="both">英美对照</option><option value="off">关闭</option>
            </select>
          </Row>
          <Row title="按键音效" desc="正确按键的机械键盘音与错误提示音">
            <Switch
              checked={settings.sound}
              onChange={(v) => update({ sound: v })}
              label="按键音效"
            />
          </Row>
          <Row title="自动朗读" desc="跟打时朗读新单词或段落。听写模式始终播放发音">
            <Switch
              checked={settings.autoSpeak}
              onChange={(v) => update({ autoSpeak: v })}
              label="自动朗读"
            />
          </Row>

          <Row title="默认显示中文对照" desc="可在文章练习中随时切换">
            <Switch
              checked={settings.articleShowZh}
              onChange={(v) => update({ articleShowZh: v })}
              label="默认显示中文对照"
            />
          </Row>
        </Section>
      </>}
      {counts && <>
        <Section icon={Database} title="学习数据">
          <Row
            title="本机数据概览"
            desc={`练习记录 ${counts.history} 条 · 已接触 ${counts.progress} 词 · 错词 ${counts.wrong} 个 · 自定义词库 ${counts.corpora} 个 · 自定义文章 ${counts.articles} 篇`}
          >
            <span className="flex items-center gap-1.5 rounded-full bg-success/10 px-3 py-1.5 text-xs font-medium text-success">
              <Check size={13} />
              本地存储
            </span>
          </Row>
          <Row
            title="备份与恢复"
            desc={`含学习记录、已见题、语料、错词与最近 200 次语境拼写提交，不含续练草稿和模型配置。当前约 ${counts.size} KB，请妥善保管`}
          >
            <div className="flex items-center gap-2">
              <button
                onClick={handleExport}
                className="ui-control ui-control-primary"
              >
                <Download size={13} />
                导出备份
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                className="ui-control ui-control-outline"
              >
                <Upload size={13} />
                导入恢复
              </button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportFile(e.target.files?.[0])}
              />
            </div>
          </Row>

          {backupMsg && (
            <div
              className={`py-3 text-xs font-medium ${
                backupMsg.ok ? 'text-success' : 'text-danger'
              }`}
            >
              {backupMsg.text}
            </div>
          )}

          <Row title="清空练习记录" desc="包含打卡热力图与 WPM 趋势数据">
            <button
              onClick={clearHistory}
              className="ui-control ui-control-outline text-ui-error"
            >
              <Trash2 size={13} />
              清空
            </button>
          </Row>
          <Row title="清空语境数据" desc="删除已保存题组、语境成绩及相关草稿，保留文章和普通单词进度">
            <button className="ui-control ui-control-outline text-ui-error" onClick={() => {
              if (window.confirm('确定删除本机全部语境题组和语境记录吗？') && storage.clearLearning()) setRefreshKey(k => k + 1);
            }}><Trash2 size={13} />清空</button>
          </Row>
          <Row title="清空错词本">
            <button
              onClick={clearWrongBook}
              className="ui-control ui-control-outline text-ui-error"
            >
              <Trash2 size={13} />
              清空
            </button>
          </Row>
        </Section>

        <details className="break-words px-1 text-xs text-ui-muted">
          <summary className="cursor-pointer py-2">离线音标数据 · open-dict-data / ipa-dict</summary>
          <pre className="whitespace-pre-wrap font-sans">{license}</pre>
        </details>
        <p className="px-1 text-xs leading-relaxed text-ui-muted">
          提示：练习记录、错词本、自定义词库与文章保存在浏览器本地。仅在确认调用 AI 时发送所选内容。换浏览器或清理浏览器数据会丢失。
        </p>
      </>}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { Coverage, libraryCoverage } from '../services/corpusService';
import { useStorage } from '../storage/StorageContext';
import { readDraft } from '../storage/drafts';
import { isWordDraft } from '../engine/followEngine';

export default function LibraryProgress({ level, count, compact = false }: {
  level: string; count: number; compact?: boolean;
}) {
  const storage = useStorage();
  const [data, setData] = useState<Coverage>();
  const [failed, setFailed] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  useEffect(() => {
    let active = true;
    // 等离开的练习页把最后一次输入写入草稿。
    setHasDraft(Boolean(readDraft('words:' + level, isWordDraft)));
    const progress = storage.getProgress();
    if (progress.length === 0) setData({ total: count, seen: 0, learning: 0, mastered: 0, due: 0 });
    else libraryCoverage(level, storage, progress)
      .then(value => { if (active) setData(value); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [level, count, storage]);
  const url = '/practice?level=' + encodeURIComponent(level);
  const percent = data?.total ? data.seen / data.total * 100 : 0;
  return (
    <div className="mt-auto grid gap-3 pt-4">
      {data ? (
        <>
          <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums text-ui-muted">
            <span>已接触 {data.seen} / {data.total} 词</span>
            <span className="font-medium text-ui-accent">{Number(percent.toFixed(2))}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-ui-subtle" role="progressbar" aria-label="词库覆盖率"
            aria-valuenow={Number(percent.toFixed(2))}>
            <div className="h-full rounded-full bg-ui-accent" style={{width: percent + '%'}}/>
          </div>
          <div className={compact ? 'flex flex-wrap justify-between gap-1 text-xs text-ui-muted' : 'grid grid-cols-2 gap-2 text-sm text-ui-muted sm:grid-cols-4'}>
            <span>未学习 {data.total - data.seen}</span>
            {!compact && <span>已接触未复习 {data.seen - data.learning - data.mastered}</span>}
            <span>待巩固 {data.learning}</span>
            <span className="text-ui-success">已掌握 {data.mastered}</span>
          </div>
        </>
      ) : <p className="text-xs text-ui-muted">{failed ? '词库暂时无法加载' : '正在计算进度…'}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Link to={url} onClick={() => storage.saveSettings({ ...storage.getSettings(), defaultLevel: level })}
          className={`ui-control text-xs ${compact ? 'ui-control-outline flex-1' : 'ui-control-primary'}`}>
          {hasDraft ? '继续练习' : '开始练习'}<ArrowRight size={14} aria-hidden />
        </Link>
        {data && data.due > 0 && <Link to={url + '&source=review'} className="ui-control bg-ui-accent-soft text-xs text-ui-accent">
          <RotateCcw size={14} aria-hidden />复习 {data.due}
        </Link>}
      </div>
    </div>
  );
}

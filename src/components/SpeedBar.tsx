import { FollowStats } from '../engine/followEngine';
import { formatDuration } from '../engine/stats';

export default function SpeedBar({
  stats,
  compact = false,
  panel = false,
}: {
  stats: FollowStats;
  compact?: boolean;
  panel?: boolean;
}) {
  const started = stats.totalKeystrokes > 0;
  const items = [
    { label: 'WPM', value: started ? String(stats.wpm) : '—' },
    { label: '按键正确率', value: started ? `${stats.accuracy}%` : '—' },
    { label: '用时', value: formatDuration(stats.elapsedSec) },
    { label: '输入次数', value: String(stats.totalKeystrokes), wide: true },
    { label: '正确按键', value: String(stats.correctKeystrokes), wide: true },
  ];

  if (panel && !compact) {
    return (
      <section aria-label="本轮表现" className="ui-card min-w-0 p-4 xl:p-5">
        <h2 className="mb-4 hidden text-sm font-semibold text-ui-ink xl:block">本轮表现</h2>
        <dl className="grid grid-cols-3 items-stretch gap-2 xl:grid-cols-2 xl:gap-3">
          {items.filter(({ wide }) => !wide).map(({ label, value }, index) => (
            <div key={label} className={`flex min-w-0 flex-col justify-center gap-1 rounded-xl px-2.5 py-2.5 xl:px-3.5 ${
              index === 0 ? 'bg-ui-accent-soft text-ui-accent xl:col-span-2 xl:px-4 xl:py-4' : 'bg-ui-subtle text-ui-ink'
            }`}>
              <dt className={`text-xs ${index === 0 ? '' : 'text-ui-muted'}`}>{label}</dt>
              <dd className={`tabular-nums ${index === 0 ? 'text-xl font-semibold xl:text-[2.75rem] xl:leading-none' : 'text-xl font-semibold'}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 hidden justify-between gap-2 border-t border-ui-border pt-3 text-xs tabular-nums text-ui-muted xl:flex">
          <span>输入 {stats.totalKeystrokes} 次</span>
          <span>正确 {stats.correctKeystrokes} 次</span>
        </p>
      </section>
    );
  }

  return (
    <dl
      aria-label="本轮表现"
      className={`ui-card grid w-full grid-cols-3 divide-x divide-ui-border ${
        compact ? 'py-1.5' : 'py-3 sm:grid-cols-5 sm:py-4'
      }`}
    >
      {items.filter(({ wide }) => !compact || !wide).map(({ label, value, wide }) => (
        <div key={label} className={`flex min-w-0 flex-col items-center gap-0.5 ${wide ? 'hidden sm:flex' : ''}`}>
          <dt className="text-xs text-ui-muted">{label}</dt>
          <dd
            className={`font-semibold tabular-nums text-ui-ink ${
              compact ? 'text-base' : 'text-lg sm:text-xl'
            }`}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

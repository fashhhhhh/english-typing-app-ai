import { FollowStats } from '../engine/followEngine';
import { formatDuration } from '../engine/stats';

export default function SpeedBar({
  stats,
  compact = false,
  inline = false,
}: {
  stats: FollowStats;
  compact?: boolean;
  inline?: boolean;
}) {
  const started = stats.totalKeystrokes > 0;
  const items = [
    { label: 'WPM', value: started ? String(stats.wpm) : '—' },
    { label: '按键正确率', value: started ? `${stats.accuracy}%` : '—' },
    { label: '用时', value: formatDuration(stats.elapsedSec) },
    { label: '输入次数', value: String(stats.totalKeystrokes), wide: true },
    { label: '正确按键', value: String(stats.correctKeystrokes), wide: true },
  ];

  return (
    <dl
      aria-label="本轮表现"
      title={inline ? '输入 ' + stats.totalKeystrokes + ' 次 · 正确 ' + stats.correctKeystrokes + ' 次' : undefined}
      className={inline ? 'practice-stats' : `ui-card grid w-full grid-cols-3 divide-x divide-ui-border ${
        compact ? 'py-1.5' : 'py-3 sm:grid-cols-5 sm:py-4'
      }`}
    >
      {items.filter(({ wide }) => !wide || (!compact && !inline)).map(({ label, value, wide }) => (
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

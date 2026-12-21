import { ChevronDown, Library } from 'lucide-react';
import { LevelMeta } from '../services/corpusService';

interface LibrarySelectProps {
  levels: LevelMeta[];
  value: string;
  onChange: (id: string) => void;
}

export default function LibrarySelect({ levels, value, onChange }: LibrarySelectProps) {
  return (
    <div className="relative min-w-0 max-w-full">
      <Library size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ui-accent" aria-hidden />
      <select
        aria-label="选择词库"
        className="min-h-11 max-w-full cursor-pointer appearance-none rounded-xl border border-ui-border bg-ui-surface py-2 pl-8 pr-7 text-xs font-medium text-ui-ink hover:border-ui-accent sm:pr-8 sm:text-sm"
        value={value}
        onChange={(event) => {
          onChange(event.currentTarget.value);
          event.currentTarget.blur();
        }}
      >
        {levels.map((level) => (
          <option key={level.id} value={level.id}>{level.name}</option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ui-muted" aria-hidden />
    </div>
  );
}

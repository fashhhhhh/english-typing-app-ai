/** 章节进度条 */
export default function ChapterProgress({ progress }: { progress: number }) {
  const value = Math.min(100, Math.max(0, progress));
  return (
    <div className="w-full" role="progressbar" aria-label="练习进度" aria-valuenow={value}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-ui-subtle">
        <div
          className="h-full rounded-full bg-ui-accent motion-safe:transition-[width] motion-safe:duration-300"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}

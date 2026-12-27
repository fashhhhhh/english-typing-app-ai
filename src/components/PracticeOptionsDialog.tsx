import { useId, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import Switch from './Switch';
import { AppSettings } from '../storage/types';

export type PracticeOptions = Pick<AppSettings, 'chapterSize' | 'infinite' | 'sound' | 'autoSpeak'>;

interface Props {
  settings: PracticeOptions;
  dictation: boolean;
  fixedSize: boolean;
  onSave: (settings: PracticeOptions) => void;
}

export default function PracticeOptionsDialog({ settings, dictation, fixedSize, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [draft, setDraft] = useState(settings);
  const [size, setSize] = useState(String(settings.chapterSize));

  return (
    <>
      <button
        type="button"
        aria-label="练习设置"
        aria-haspopup="dialog"
        aria-controls={id}
        className="ui-control ui-control-outline w-11 px-0 sm:w-auto sm:px-3"
        onClick={() => {
          setDraft(settings);
          setSize(String(settings.chapterSize));
          dialog.current?.showModal();
          closeButton.current?.focus({ preventScroll: true });
        }}
      >
        <SlidersHorizontal size={16} aria-hidden /><span className="hidden sm:inline">练习设置</span>
      </button>

      <dialog
        id={id}
        ref={dialog}
        aria-labelledby={`${id}-title`}
        className="practice-options fixed inset-x-0 bottom-0 top-auto mx-auto mb-0 max-h-[90dvh] w-full max-w-md overscroll-contain rounded-t-3xl sm:inset-0 sm:m-auto sm:rounded-2xl sm:p-6 border border-ui-border bg-ui-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-ui-ink"
      >
        <header className="flex min-h-11 items-center justify-between">
          <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">练习设置</h2>
          <button ref={closeButton} type="button" aria-label="关闭练习设置" onClick={() => dialog.current?.close()} className="ui-control ui-icon-control">
            <X size={18} aria-hidden />
          </button>
        </header>
        <form
          className="mt-3 grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            dialog.current?.close();
            onSave({ ...draft, chapterSize: draft.infinite ? settings.chapterSize : Number(size) });
          }}
        >
          {!fixedSize && <label className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-ui-subtle px-3 text-sm">
            每组词数
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={100}
              required
              disabled={draft.infinite}
              value={size}
              onChange={(event) => setSize(event.currentTarget.value)}
              className="min-h-11 w-20 rounded-lg border border-ui-border bg-ui-surface px-2 text-center text-base tabular-nums text-ui-ink disabled:opacity-50"
            />
          </label>}
          {([
            { key: 'infinite', label: '无限练习' },
            { key: 'sound', label: '按键音效' },
            { key: 'autoSpeak', label: '自动朗读（跟打）' },
          ] as const).filter(({key}) => !fixedSize || key !== 'infinite').map(({ key, label }) => (
            <label key={key} className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-ui-subtle px-3 text-sm">
              {label}
              <Switch checked={draft[key]} label={label} disabled={key === 'autoSpeak' && dictation}
                onChange={checked => setDraft(previous => ({ ...previous, [key]: checked }))} />
            </label>
          ))}
          <div className="hidden justify-between gap-2 px-1 py-2 text-xs text-ui-muted sm:flex">
            <span>暂停 <kbd>Esc</kbd></span>
            <span>朗读 <kbd>Ctrl + J</kbd></span>
            <span>切词 <kbd>Ctrl + Shift + ←/→</kbd></span>
          </div>
          <button type="submit" className="ui-control ui-control-primary mt-2">完成</button>
        </form>
      </dialog>
    </>
  );
}

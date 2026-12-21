import { Ear, EyeOff, Keyboard, LetterText, TextCursorInput } from 'lucide-react';
import { WORD_MODES, WordMode } from '../storage/types';

const modes = [
  ['follow', Keyboard, '对照英文，输入完整单词'],
  ['gap', TextCursorInput, '显示部分字母，输入完整单词'],
  ['initial', LetterText, '只显示首字母，输入完整单词'],
  ['dictation', EyeOff, '根据中文释义拼写'],
  ['listen', Ear, '听发音拼写，可随时重听'],
] as const;

export default function WordModes({ value, onChange }: { value: WordMode; onChange: (mode: WordMode) => void }) {
  return (
    <div role="group" aria-label="练习模式" className="flex min-w-0 items-center gap-0.5 rounded-xl bg-ui-subtle p-1">
      {modes.map(([id, Icon, title]) => (
        <button
          key={id}
          type="button"
          title={title}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className="ui-control min-w-0 flex-1 gap-1.5 whitespace-nowrap rounded-lg px-1.5 text-xs sm:flex-auto sm:px-3 sm:text-sm"
        >
          <Icon size={16} className="hidden sm:block" aria-hidden />{WORD_MODES[id]}
        </button>
      ))}
    </div>
  );
}

import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { normalize, validTarget } from './cards';
import { levels, type Level } from './contracts';

export function WordPicker({ words, change }: { words: string[]; change: (next: string[]) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  function add() {
    const next = [
      ...new Set([
        ...words,
        ...text
          .split(/[,\n，、]+/)
          .map(normalize)
          .filter(Boolean),
      ]),
    ];
    if (next.length > 5 || !next.every(validTarget)) {
      setError('最多 5 个英文词或短语，用逗号分开。');
      return;
    }
    change(next);
    setText('');
    setError('');
  }
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2 empty:hidden">
        {words.map((w) => (
          <button
            key={w}
            aria-label={'移除目标词 ' + w}
            className="ui-control bg-ui-accent-soft text-ui-accent"
            onClick={() => change(words.filter((x) => x !== w))}
          >
            {w}
            <X size={14} />
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <input
          className="study-input"
          placeholder="输入词或短语，用逗号分开"
          aria-label="添加目标词"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) add();
          }}
        />
        <button className="ui-control ui-control-outline" disabled={!text.trim()} onClick={add}>
          <Plus size={16} />
          添加
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-ui-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function Options({
  topic,
  level,
  length,
  setTopic,
  setLevel,
  setLength,
}: {
  topic: string;
  level: Level;
  length: number;
  setTopic: (v: string) => void;
  setLevel: (v: Level) => void;
  setLength: (n: number) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-[2fr_1fr_1fr]">
      <label className="col-span-2 sm:col-span-1">
        短文主题
        <input className="study-input" value={topic} maxLength={80} onChange={(e) => setTopic(e.target.value)} />
      </label>
      <label>
        难度
        <select className="study-input" value={level} onChange={(e) => setLevel(e.target.value as Level)}>
          {Object.entries(levels).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <label>
        目标词数
        <input
          type="number"
          className="study-input"
          min={40}
          max={200}
          value={length || ''}
          onChange={(e) => setLength(+e.target.value)}
        />
      </label>
    </div>
  );
}

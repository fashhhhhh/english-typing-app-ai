import { useRef, useState } from 'react';
import { configureKey, useConfigured } from './client';

export default function ApiKey() {
  const configured = useConfigured();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  function enable() {
    const field = input.current;
    if (!field) return;
    const value = field.value.trim();
    if (!/^sk-[A-Za-z0-9_-]{12,}$/.test(value)) {
      setError('请粘贴完整的 DeepSeek API Key，以 sk- 开头。');
      field.focus();
      return;
    }
    field.value = '';
    setError('');
    configureKey(value);
  }
  return (
    <div className="grid min-w-0 gap-2 text-sm leading-6 text-ui-muted">
      {configured ? (
        <div className="flex flex-wrap items-center gap-3">
          <strong className="text-ui-accent" role="status">已填写密钥 · deepseek-flash</strong>
          <button type="button" className="ui-control ui-control-outline" onClick={() => configureKey('')}>
            清除密钥
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="font-medium text-ui-ink" htmlFor="deepseek-key">DeepSeek API Key</label>
            <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener noreferrer"
              className="text-ui-accent underline underline-offset-4">获取个人密钥</a>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input id="deepseek-key" ref={input} type="password" autoComplete="off" spellCheck={false}
              autoCapitalize="none" placeholder="sk-…" maxLength={256}
              className="min-h-11 w-36 min-w-0 flex-1 rounded-xl border border-ui-border bg-ui-subtle px-3 text-base text-ui-ink"
              onChange={() => setError('')}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enable(); } }} />
            <button type="button" className="ui-control ui-control-primary" onClick={enable}>本次启用</button>
          </div>
          {error && <p role="alert" className="text-red-500">{error}</p>}
        </>
      )}
      <p>密钥仅保留在当前页面，刷新或关闭后清除。每次确认后，浏览器会将密钥和选定内容直接发给 DeepSeek，费用由你的账户承担。</p>
      {!configured && <p>不填写也能使用本地例句和规则练习。</p>}
    </div>
  );
}

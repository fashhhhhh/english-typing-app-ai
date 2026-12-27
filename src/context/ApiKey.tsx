import { useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, Trash2 } from 'lucide-react';
import { removeKey, saveKey, useCredential, validKey } from './credential';

export default function ApiKey() {
  const mode = useCredential();
  const input = useRef<HTMLInputElement>(null);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const configured = mode === 'saved' || mode === 'temporary';
  const persist = remember && mode !== 'unavailable';

  async function changeKey() {
    if (busy) return;
    const value = input.current?.value.trim() ?? '';
    if (!configured && !validKey(value)) {
      setError('请粘贴完整的 DeepSeek API Key，以 sk- 开头。');
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (configured) await removeKey();
      else await saveKey(value, persist);
      if (input.current) input.current.value = '';
    } catch {
      setError(configured ? '删除失败，请检查浏览器存储权限后重试。' : '未能保存密钥，请检查存储权限，或取消勾选后仅本次启用。');
    } finally {
      setBusy(false);
    }
  }

  if (mode === 'loading') return <p role="status" className="text-sm text-ui-muted">正在读取密钥状态…</p>;
  return (
    <div className="grid min-w-0 gap-3 text-sm leading-6 text-ui-muted">
      {configured ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className="flex items-center gap-2 text-ui-success" role="status">
            <CheckCircle2 size={17} />DeepSeek · {mode === 'saved' ? '已保存到此浏览器' : '仅本次启用'}
          </strong>
          <button type="button" disabled={busy} className="ui-control ui-control-outline text-ui-error" onClick={changeKey}>
            <Trash2 size={15} />删除密钥
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="font-medium text-ui-ink" htmlFor="deepseek-key">DeepSeek API Key</label>
            <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-ui-accent">获取个人密钥 <ExternalLink size={13} /></a>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input id="deepseek-key" ref={input} type="password" autoComplete="off" spellCheck={false}
              autoCapitalize="none" placeholder="sk-…" maxLength={256} disabled={busy}
              className="study-input mt-0 w-32 flex-1"
              onChange={() => setError('')}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void changeKey(); } }} />
            <button type="button" disabled={busy} className="ui-control ui-control-primary" onClick={changeKey}>
              {persist ? '保存并启用' : '本次启用'}
            </button>
          </div>
          {mode === 'unavailable' ? <p role="alert">无法读取浏览器存储，仅可临时启用。</p> : (
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={remember} disabled={busy} className="size-4 accent-[var(--ui-action)]"
                onChange={e => { setRemember(e.target.checked); setError(''); }} />
              记住密钥（仅限个人设备）
            </label>
          )}
        </>
      )}
      {error && <p role="alert" className="text-ui-error">{error}</p>}
      <p className="text-xs leading-5">密钥不随备份导出，可在设置中删除。确认发送后才会调用 DeepSeek，费用由你的账户承担。</p>
    </div>
  );
}

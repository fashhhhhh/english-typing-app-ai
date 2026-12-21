import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { endpoint, Failure, infer } from '../../shared/model.mjs';
import type { Meta, RequestData } from './contracts';
export type ModelRequest = RequestData | { kind: 'assistant'; intent: string; steps: unknown[] };
export type RunModel = (data: ModelRequest) => Promise<{ result: unknown; meta: Meta }>;

const localStatus = '未配置模型 · 本地模式';
const modelName = 'deepseek-flash';
// Only expose configuration state to React. The key never enters app storage or the backup.
let key = '';
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function useConfigured() {
  return useSyncExternalStore(subscribe, () => !!key);
}
export function configureKey(value: string) {
  key = value;
  listeners.forEach((notify) => notify());
}
window.addEventListener('pagehide', () => configureKey(''));

const messages: Record<number, string> = {
  401: 'API Key 无效，请在设置中清除后重新填写。',
  402: 'DeepSeek 账户余额不足，请检查账户余额。',
  403: 'DeepSeek 拒绝了请求，请检查账户权限。',
  422: '模型返回格式无效，请重试。',
  429: '请求频率过高，请稍后重试。',
  504: 'DeepSeek 请求超时，请稍后重试。',
};

async function send(data: ModelRequest, signal: AbortSignal) {
  if (!key) throw new Error('请先填写 DeepSeek API Key');
  try {
    return await infer({ url: endpoint, model: modelName, key }, data, signal);
  } catch (e) {
    signal.throwIfAborted();
    throw new Error((e instanceof Failure && messages[e.status]) || '无法连接 DeepSeek，请检查网络或使用本地练习。');
  }
}

export function useModel() {
  const model = useConfigured() ? modelName : '';
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState<ModelRequest>();
  const [running, setRunning] = useState(false);
  const [meta, setMeta] = useState<Meta>();
  const controller = useRef<AbortController>();
  const accept = useRef<(accepted: boolean) => void>();
  function cancel() {
    controller.current?.abort();
    accept.current?.(false);
    setRunning(false);
    setPending(undefined);
    setStatus('已取消，草稿保留');
  }
  useEffect(() => {
    return () => {
      controller.current?.abort();
      accept.current?.(false);
    };
  }, [model]);
  const request: RunModel = async (data) => {
    if (!model) throw new Error('未配置模型');
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setPending(data);
    setRunning(true);
    const ok = await new Promise<boolean>((resolve) => {
      accept.current = resolve;
    });
    if (!ok || current.signal.aborted) throw new DOMException('已取消', 'AbortError');
    setPending(undefined);
    setStatus('生成中…');
    try {
      const value = await send(data, current.signal);
      current.signal.throwIfAborted();
      setMeta(value.meta);
      setStatus('已收到返回 · ' + value.meta.ms + ' ms · ' + (value.meta.tokens ?? '未知') + ' tokens');
      return value;
    } catch (e) {
      if (!current.signal.aborted) setStatus(e instanceof Error ? e.message : '调用失败');
      throw e;
    } finally {
      if (controller.current === current) setRunning(false);
    }
  };
  return { model, status: model ? status : localStatus, running, request, pending, meta, cancel, approve: () => accept.current?.(true) };
}

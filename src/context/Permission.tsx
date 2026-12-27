import { Link } from 'react-router-dom';
import ApiKey from './ApiKey';
import { useEffect, useRef } from 'react';
import type { useModel, ModelRequest } from './client';
import { levels } from './contracts';
import { isObject } from '../storage/schema';

function Sending({ data }: { data: ModelRequest }) {
  if (data.kind === 'assistant')
    return (
      <>
        <p>
          <b>学习需求</b>　{data.intent}
        </p>
        {data.steps.map((step, i) => (
          <p key={i}>
            <b>工具摘要 {i + 1}</b>　
            {isObject(step) && typeof step.summary === 'string' ? step.summary : JSON.stringify(step)}
          </p>
        ))}
      </>
    );
  return (
    <>
      <p>
        <b>{levels[data.level]}</b>　
        {data.kind === 'practice' && (data.sentencesOnly ? '独立例句' : data.topic + ' · 约 ' + data.length + ' 词')}
      </p>
      {data.items.map((item) => (
        <div key={item.id}>
          <b lang="en">{item.target}</b> {item.sense || item.meaning}
          {item.focus !== undefined && <span>　练习第 {item.focus + 1} 个字母</span>}
          {'sentence' in item && typeof item.sentence === 'string' && <p lang="en">{item.sentence}</p>}
        </div>
      ))}
    </>
  );
}

export function Permission({ service }: { service: ReturnType<typeof useModel> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (service.pending) el?.showModal();
    return () => el?.close();
  }, [service.pending]);
  return (
    <>
      {service.model ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-ui-muted" role="status">
          {service.model} {service.status}
          <Link to="/settings" className="text-ui-accent hover:underline">管理密钥</Link>
          {service.running && (
            <button className="ui-control" onClick={service.cancel}>
              取消请求
            </button>
          )}
        </div>
      ) : (
        <details className="min-w-0 text-sm">
          <summary className="cursor-pointer py-2 font-medium text-ui-accent">用个人 API Key 启用 DeepSeek</summary>
          <ApiKey />
        </details>
      )}
      <dialog
        aria-labelledby="model-confirm-title"
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          service.cancel();
        }}
        className="word-result ui-card m-auto max-h-[85dvh] w-[min(92vw,36rem)] overflow-y-auto p-5 text-ui-ink"
      >
        <h2 id="model-confirm-title" className="font-semibold">
          确认发送给 {service.model}？
        </h2>
        <p className="my-3 text-sm">
          用于
          {service.pending?.kind === 'assistant'
            ? '选择下一步工具或回答问题'
            : service.pending?.kind === 'context'
              ? '分析所选原句并出题'
              : service.pending?.sentencesOnly
                ? '生成例句和练习'
                : '创作主题短文和练习'}
          。本次请求可能产生费用，内容如下。
        </p>
        <div className="grid max-h-[44dvh] gap-3 overflow-auto whitespace-pre-wrap rounded-xl bg-ui-subtle p-4 text-sm leading-6 [overflow-wrap:anywhere]">
          {service.pending && <Sending data={service.pending} />}
          <details>
            <summary className="cursor-pointer text-ui-accent">查看请求字段</summary>
            <pre className="whitespace-pre-wrap text-xs">{JSON.stringify(service.pending, null, 2)}</pre>
          </details>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="ui-control ui-control-outline" onClick={service.cancel}>
            取消
          </button>
          <button className="ui-control ui-control-primary" onClick={service.approve}>
            确认发送一次
          </button>
        </div>
      </dialog>
    </>
  );
}

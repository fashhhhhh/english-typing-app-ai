import { useEffect, useRef, useState } from 'react';
import { genId } from '../storage/localProvider';
import { useStorage } from '../storage/StorageContext';
import type { CustomArticle } from '../storage/types';
import { getWordsByLevel } from '../services/corpusService';
import { normalize } from './cards';
import { useModel } from './client';
import { decode, locate, type Anchor, type Level, type RequestData } from './contracts';
import { draft, edit, replaceCard, type Draft, type RetryItem } from './draft';
import { enter, observe } from './report';

export function useDictionary() {
  const storage = useStorage();
  const [dictionary, setDictionary] = useState(new Map<string, string>());
  useEffect(() => {
    let live = true;
    getWordsByLevel('cet4', storage)
      .then((pool) => {
        if (live) setDictionary(new Map(pool.map(([k, v]) => [normalize(k), v])));
      })
      .catch(() => {
        if (live) setDictionary(new Map());
      });
    return () => {
      live = false;
    };
  }, [storage]);
  return dictionary;
}

export function useGeneration(entry: 'studio' | 'assistant' = 'studio') {
  const service = useModel();
  const task = useRef('');
  function begin() {
    if (!task.current) {
      task.current = genId();
      enter(task.current, entry);
    }
    return task.current;
  }
  useEffect(() => {
    begin();
  }, []);
  const [preview, setPreview] = useState<Draft>();
  const [message, setMessage] = useState('');
  const revision = useRef(0);
  function cancel() {
    revision.current++;
    if (preview || service.running) {
      observe(task.current, 'cancelled');
      task.current = '';
    }
    if (service.running) service.cancel();
    setPreview(undefined);
    setMessage('已取消，未写入题组。');
  }
  async function generate(
    req: RequestData,
    anchors: Map<string, Anchor>,
    pasted?: CustomArticle,
    replace?: RetryItem,
  ) {
    const job = ++revision.current;
    setMessage('');
    const id = replace && preview ? preview.id : begin();
    if (!replace) observe(id, 'requested', req.items.length, 'model');
    const start = Date.now();
    try {
      const { result, meta } = await service.request(req);
      if (job !== revision.current) return;
      const decoded = decode(result, req, id, anchors);
      observe(
        id,
        decoded.cards.length ? 'returned' : 'invalid',
        replace && preview ? preview.cards.length : decoded.cards.length,
        'model',
        meta.ms,
        meta,
      );
      if (!decoded.cards.length) {
        setMessage('无有效题，可修订后重试。' + decoded.issues.join('　'));
        return;
      }
      if (replace && preview) {
        const card = { ...decoded.cards[0], id: replace.id, senseKey: replace.senseKey };
        const next = preview.cards.some((c) => c.id === replace.id)
          ? replaceCard(preview, card)
          : edit(preview, {
              cards: [...preview.cards, card],
              issues: preview.issues.filter((s) => !s.startsWith(card.target + ' · ')),
            });
        setPreview({ ...next, meta, missing: preview.missing?.filter((c) => c.id !== replace.id) });
        return;
      }
      if (pasted) decoded.article = pasted;
      const next = draft(
        id,
        decoded,
        req.items.map((t) => t.target),
        !!decoded.article,
        meta,
      );
      next.missing = req.items.flatMap((t) => {
        const key = id + '-' + t.id;
        if (next.cards.some((c) => c.id === key)) return [];
        const anchor = anchors.get(t.id) || (next.article && locate(next.article, t.target));
        return anchor ? [{ ...anchor, target: t.target, sense: t.sense, id: key, senseKey: 'model:' + key }] : [];
      });
      setPreview(next);
      return next;
    } catch (e) {
      observe(
        id,
        e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed',
        0,
        'model',
        Date.now() - start,
      );
      if (job === revision.current && !(e instanceof DOMException && e.name === 'AbortError'))
        setMessage(e instanceof Error ? e.message + '。草稿已保留，可重试。' : '服务不可用');
    }
  }
  function retry(c: RetryItem, level: Level) {
    const { articleId, paragraph, sentence, offset } = c;
    return generate(
      {
        kind: 'context',
        items: [{ id: 'q0', target: c.target, sentence, sense: c.sense }],
        level,
        promptVersion: 'B',
      },
      new Map([['q0', { articleId, paragraph, sentence, offset }]]),
      undefined,
      c,
    );
  }
  return { service, preview, setPreview, message, setMessage, cancel, generate, retry, begin };
}

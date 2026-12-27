import { useSyncExternalStore } from 'react';

// Separate from learning records and JSON backups. The encrypted bytes and
// non-extractable CryptoKey are written and removed as a single record.
const database = 'typeenglish-ai-credentials';
const id = 'deepseek';
export const validKey = (value: string) => /^sk-[A-Za-z0-9_-]{12,253}$/.test(value);

interface SavedKey {
  cipher: ArrayBuffer;
  iv: Uint8Array<ArrayBuffer>;
  key: CryptoKey;
}

async function transaction<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('keys', mode);
      const result = run(tx.objectStore('keys'));
      tx.oncomplete = () => resolve(result.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function persist(value: string) {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(value));
  await transaction('readwrite', s => s.put({ cipher, iv, key }, id));
}

type Mode = 'loading' | 'empty' | 'saved' | 'temporary' | 'unavailable';
let mode: Mode = 'loading';
let temporary = '';
let revision = 0;
const listeners = new Set<() => void>();

function update(next: Mode) {
  mode = next;
  listeners.forEach(notify => notify());
}

export function useCredential() {
  return useSyncExternalStore(subscribe, () => mode);
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) void refresh();
  return () => { listeners.delete(notify); };
}

async function refresh() {
  if (temporary) return;
  const current = ++revision;
  try {
    const exists = await transaction('readonly', s => s.count(id));
    if (current === revision) update(exists ? 'saved' : 'empty');
  } catch {
    if (current === revision) update('unavailable');
  }
}

let channel: BroadcastChannel | undefined;
try {
  channel = new BroadcastChannel(database);
  channel.onmessage = refresh;
} catch { /* Some private contexts restrict cross-tab communication. */ }
window.addEventListener('pagehide', () => {
  if (temporary) {
    temporary = '';
    update('empty');
  }
});
window.addEventListener('pageshow', e => { if (e.persisted) void refresh(); });
window.addEventListener('focus', () => { if (listeners.size) void refresh(); });

export async function saveKey(value: string, remember: boolean) {
  if (remember) await persist(value);
  revision++;
  temporary = remember ? '' : value;
  update(remember ? 'saved' : 'temporary');
  if (remember) channel?.postMessage('changed');
}

export async function removeKey() {
  const localOnly = !!temporary;
  if (!localOnly) await transaction('readwrite', s => s.delete(id));
  revision++;
  temporary = '';
  update('empty');
  if (localOnly) await refresh();
  else channel?.postMessage('changed');
}

// Re-read after consent in case a suspended tab missed a deletion.
export async function readKey() {
  if (temporary) return temporary;
  const saved: SavedKey | undefined = await transaction('readonly', s => s.get(id));
  if (!saved) {
    update('empty');
    return '';
  }
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: saved.iv }, saved.key, saved.cipher);
  const value = new TextDecoder().decode(data);
  if (!validKey(value)) throw new Error('Invalid credential');
  return value;
}

// 草稿仅在本机续练，不随历史备份迁移。
const PREFIX = 'ai_eta_draft_';

export function readDraft<T>(id: string, valid: (value: unknown) => value is T): T | undefined {
  try {
    const raw = window.localStorage.getItem(PREFIX + id);
    if (!raw) return;
    const parsed: unknown = JSON.parse(raw);
    if (valid(parsed)) return parsed;
  } catch { /* 无法读取时仍可练习 */ }
}

export function saveDraft(id: string, value: unknown) {
  try {
    window.localStorage.setItem(PREFIX + id, JSON.stringify(value));
  } catch {
    window.dispatchEvent(new Event('eta:storage-error'));
  }
}

export function discardDraft(id: string) {
  try { window.localStorage.removeItem(PREFIX + id); } catch { /* 本机存储不可用 */ }
}

export function clearDrafts(section = '') {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(PREFIX + section)) discardDraft(key.slice(PREFIX.length));
    }
  } catch { /* 本机存储不可用 */ }
}

import type {
  Activity, ClipboardEntry, Conversation, DeviceProfile, Execution, LocalMeta, Note, ProviderDoc,
  Settings, Shortcut, Task, TriggerRule, Usage, VaultCheck, VaultEntry, WidgetConfig, Workflow,
} from './types';
import { DEFAULT_WIDGETS } from './seed';
import { api, setRunToken } from './api';
import { uid } from './utils';

/**
 * Lớp dữ liệu phía client — KHÔNG còn localStorage.
 *
 * Toàn bộ dữ liệu nghiệp vụ nằm trên server (MongoDB qua API, xem
 * server/src/store/mongoStore.js). Module này chỉ giữ một bản cache trong
 * bộ nhớ (RAM) để các trang đọc đồng bộ như trước; mọi thay đổi đều được
 * ghi qua API ngay khi xảy ra, và cache được nạp lại từ GET /api/bootstrap
 * mỗi lần đăng nhập / mở app. Tắt tab là cache mất — dữ liệu thật nằm ở server.
 */

export interface DB {
  version: number;
  createdAt: string;
  settings: Settings;
  meta: LocalMeta;
  shortcuts: Shortcut[];
  workflows: Workflow[];
  executions: Execution[];
  activities: Activity[];
  usage: Usage[];
  conversations: Conversation[];
  providers: Record<string, ProviderDoc>;
  triggers: TriggerRule[];
  notes: Note[];
  tasks: Task[];
  widgets: WidgetConfig[];
  clipboard: ClipboardEntry[];
  vault: VaultEntry[];
  vaultCheck: VaultCheck | null;
  device: DeviceProfile;
}

export type CollectionName =
  | 'shortcuts' | 'workflows' | 'executions' | 'activities' | 'usage'
  | 'conversations' | 'triggers' | 'notes' | 'tasks' | 'clipboard' | 'vault' | 'widgets';

/** Collections có route CRUD riêng trên server; còn lại đi qua /collections/:name. */
const DEDICATED: Partial<Record<CollectionName, string>> = {
  shortcuts: '/shortcuts',
  workflows: '/workflows',
};

type Listener = () => void;
const listeners = new Set<Listener>();
let version = 0;
export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  version++;
  for (const fn of listeners) fn();
}
export const getVersion = () => version;

function defaultSettings(): Settings {
  return {
    theme: 'dark',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    defaultProvider: '',
    liveAIInDemo: false,
    liveHttpInRuns: false,
    browserNotifications: false,
    displayName: 'Admin',
  };
}

function blankDB(): DB {
  const at = new Date().toISOString();
  return {
    version: 2,
    createdAt: at,
    settings: defaultSettings(),
    meta: { seeded: true, createdAt: at, runToken: '', schedulerStartedAt: null },
    shortcuts: [],
    workflows: [],
    executions: [],
    activities: [],
    usage: [],
    conversations: [],
    providers: {},
    triggers: [],
    notes: [],
    tasks: [],
    widgets: DEFAULT_WIDGETS.map((w) => ({ ...w })),
    clipboard: [],
    vault: [],
    vaultCheck: null,
    device: { name: '', lastConnectedAt: null, notes: '' },
  };
}

let cache: DB = blankDB();
let hydrated = false;
export const isHydrated = () => hydrated;

/* ------------------------- server write queue ------------------------- */
let writeChain: Promise<unknown> = Promise.resolve();
function enqueue(fn: () => Promise<unknown>) {
  writeChain = writeChain.then(fn).catch((e) => {
    console.error('[db] server write failed:', e?.message || e);
  });
  return writeChain;
}
export const flushDbWrites = () => writeChain;

function syncInsert(collection: CollectionName, doc: { id: string }) {
  const base = DEDICATED[collection];
  if (base) return enqueue(() => api.post(base, doc).catch(() => undefined));
  return enqueue(() => api.post(`/collections/${collection}`, doc).catch(() => undefined));
}
function syncUpdate(collection: CollectionName, id: string, full: Record<string, any>) {
  const base = DEDICATED[collection];
  if (base) return enqueue(() => api.put(`${base}/${id}`, full).catch(() => undefined));
  return enqueue(() => api.put(`/collections/${collection}/${id}`, full).catch(() => undefined));
}
function syncRemove(collection: CollectionName, id: string) {
  const base = DEDICATED[collection];
  if (base) return enqueue(() => api.del(`${base}/${id}`).catch(() => undefined));
  if (collection === 'conversations') return enqueue(() => api.del(`/conversations/${id}`).catch(() => undefined));
  return enqueue(() => api.del(`/collections/${collection}/${id}`).catch(() => undefined));
}

/* ------------------------------ hydration ----------------------------- */
export async function hydrateDb(): Promise<DB> {
  const data: any = await api.get('/bootstrap');
  const next = blankDB();
  if (data.settings) next.settings = { ...next.settings, ...data.settings };
  if (data.device) next.device = { ...next.device, ...data.device };
  next.vaultCheck = data.vaultCheck ?? null;
  next.meta.runToken = data.runToken || '';
  setRunToken(next.meta.runToken);
  for (const c of ['shortcuts', 'workflows', 'executions', 'activities', 'usage', 'conversations', 'triggers', 'notes', 'tasks', 'clipboard', 'vault', 'widgets'] as CollectionName[]) {
    if (Array.isArray(data[c])) (next as any)[c] = data[c];
  }
  if (Array.isArray(data.providers)) {
    next.providers = {};
    for (const p of data.providers) if (p && p.id) next.providers[p.id] = p;
  }
  if (!next.widgets.length) next.widgets = DEFAULT_WIDGETS.map((w) => ({ ...w }));
  cache = next;
  hydrated = true;
  emit();
  return cache;
}

export function clearDbCache() {
  cache = blankDB();
  hydrated = false;
  setRunToken('');
  emit();
}

/* ------------------------------- helpers ------------------------------ */
function log(type: string, message: string, meta: Record<string, any> = {}, source: 'user' | 'demo' = 'user') {
  const doc = { id: uid(), ts: new Date().toISOString(), type, message, meta, source } as Activity;
  cache.activities.push(doc);
  if (cache.activities.length > 2000) cache.activities = cache.activities.slice(-2000);
  emit();
  syncInsert('activities', doc as any);
}

function trackUsage(providerId: string, kind: string, ok: boolean) {
  const doc = { id: uid(), ts: new Date().toISOString(), providerId, kind, ok, source: 'user' } as Usage;
  cache.usage.push(doc);
  if (cache.usage.length > 5000) cache.usage = cache.usage.slice(-5000);
  emit();
  syncInsert('usage', doc as any);
}

function removeWhere<K extends CollectionName>(collection: K, predicate: (x: DB[K][number]) => boolean): number {
  const arr = cache[collection] as any[];
  const removed = arr.filter(predicate);
  (cache as any)[collection] = arr.filter((x) => !predicate(x));
  emit();
  for (const d of removed) syncRemove(collection, d.id);
  return removed.length;
}

/* -------------------------------- API --------------------------------- */
export const db = {
  get data(): DB {
    return cache;
  },
  get version() {
    return version;
  },
  save() {
    emit();
  },
  subscribe,
  log,
  trackUsage,
  removeWhere,
  uid,

  replaceCollection<K extends CollectionName>(collection: K, docs: DB[K][number][]) {
    const before = (cache[collection] as any[]).map((x) => x.id as string);
    (cache as any)[collection] = docs;
    emit();
    const after = new Set(docs.map((d: any) => d.id));
    for (const id of before) if (!after.has(id)) syncRemove(collection, id);
    for (const d of docs as any[]) syncUpdate(collection, d.id, d);
  },
  get<K extends CollectionName>(collection: K, id: string): DB[K][number] | undefined {
    return (cache[collection] as any[]).find((x) => x.id === id);
  },
  list<K extends CollectionName>(collection: K): DB[K][number][] {
    return cache[collection] as DB[K][number][];
  },
  insert<K extends CollectionName>(collection: K, doc: DB[K][number]): DB[K][number] {
    (cache[collection] as any[]).push(doc);
    emit();
    syncInsert(collection, doc as any);
    return doc;
  },
  update<K extends CollectionName>(collection: K, id: string, patch: Partial<DB[K][number]>): DB[K][number] | null {
    const arr = cache[collection] as any[];
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return null;
    arr[i] = { ...arr[i], ...patch };
    emit();
    syncUpdate(collection, id, arr[i]);
    return arr[i];
  },
  remove<K extends CollectionName>(collection: K, id: string): boolean {
    const arr = cache[collection] as any[];
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return false;
    arr.splice(i, 1);
    emit();
    syncRemove(collection, id);
    return true;
  },

  get settings(): Settings {
    return cache.settings;
  },
  patchSettings(patch: Partial<Settings>): Settings {
    cache.settings = { ...cache.settings, ...patch };
    emit();
    enqueue(() => api.put('/settings', patch).catch(() => undefined));
    return cache.settings;
  },
  get meta(): LocalMeta {
    return cache.meta;
  },
  patchMeta(patch: Partial<LocalMeta>): LocalMeta {
    // runToken chỉ đổi qua /settings/hook/regenerate ở server; các field meta
    // còn lại (schedulerStartedAt) là trạng thái phiên trong RAM.
    cache.meta = { ...cache.meta, ...patch };
    if (patch.runToken !== undefined) setRunToken(patch.runToken);
    emit();
    return cache.meta;
  },
  get device(): DeviceProfile {
    return cache.device;
  },
  patchDevice(patch: Partial<DeviceProfile>): DeviceProfile {
    cache.device = { ...cache.device, ...patch };
    emit();
    enqueue(() => api.put('/device', patch).catch(() => undefined));
    return cache.device;
  },

  get activities(): Activity[] { return cache.activities; },
  get clipboard(): ClipboardEntry[] { return cache.clipboard; },
  get notes(): Note[] { return cache.notes; },
  get shortcuts(): Shortcut[] { return cache.shortcuts; },
  get tasks(): Task[] { return cache.tasks; },
  get triggers(): TriggerRule[] { return cache.triggers; },
  get vault(): VaultEntry[] { return cache.vault; },
  get widgets(): WidgetConfig[] { return cache.widgets; },
  get workflows(): Workflow[] { return cache.workflows; },
  get vaultCheck(): VaultCheck | null { return cache.vaultCheck; },
  setVaultCheck(v: VaultCheck | null) {
    cache.vaultCheck = v;
    emit();
    enqueue(() => api.put('/vault-check', v).catch(() => undefined));
  },

  async clear(target: 'demo' | 'history' | 'activities' | 'conversations' | 'clipboard' | 'notes' | 'tasks' | 'vault'): Promise<Record<string, number>> {
    const r = await api.post<{ removed: Record<string, number> }>('/data/clear', { target });
    await hydrateDb();
    return r.removed;
  },

  exportAll() {
    return {
      format: 'iphone-smart-hub/export@2',
      mode: 'server',
      exportedAt: new Date().toISOString(),
      settings: cache.settings,
      shortcuts: cache.shortcuts,
      workflows: cache.workflows,
      executions: cache.executions,
      activities: cache.activities,
      usage: cache.usage,
      conversations: cache.conversations,
      triggers: cache.triggers,
      notes: cache.notes,
      tasks: cache.tasks,
      widgets: cache.widgets,
      clipboard: cache.clipboard,
      vault: cache.vault,
      vaultCheck: cache.vaultCheck,
      device: cache.device,
      // API keys are never exported (they live in .env / encrypted server-side).
      providers: Object.values(cache.providers).map(({ id, name, model, baseUrl, enabled }) => ({ id, name, model, baseUrl, enabled })),
    };
  },

  async importAll(raw: any): Promise<{ imported: Record<string, number> }> {
    if (!raw || typeof raw !== 'object') throw new Error('Not a valid backup file');
    const r = await api.post<{ imported: Record<string, number> }>('/data/import', raw);
    await hydrateDb();
    return r;
  },

  async resetAll(): Promise<void> {
    await api.post('/data/reset');
    await hydrateDb();
  },

  async storageEstimate() {
    let quota: number | null = null;
    let usage: number | null = null;
    try {
      if (navigator.storage?.estimate) {
        const e = await navigator.storage.estimate();
        quota = e.quota ?? null;
        usage = e.usage ?? null;
      }
    } catch {
      /* ignore */
    }
    // Dữ liệu thật nằm trên server; bytes ở đây là dung lượng cache trong RAM.
    const bytes = new Blob([JSON.stringify(cache)]).size;
    return { bytes, quota, usage };
  },
};

export function defaultWidgets(): WidgetConfig[] {
  return DEFAULT_WIDGETS.map((w) => ({ ...w }));
}

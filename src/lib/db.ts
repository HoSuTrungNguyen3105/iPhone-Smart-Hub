import type {
  Activity, ClipboardEntry, Conversation, DeviceProfile, Execution, LocalMeta, LocalProfile, Note, ProviderDoc,
  Settings, Shortcut, Task, TriggerRule, Usage, VaultCheck, VaultEntry, WidgetConfig, Workflow,
} from './types';
import { DEFAULT_WIDGETS, buildSeed } from './seed';
import { randomToken, uid } from './utils';

/**
 * Client-only persistence.
 * Everything lives in this browser's localStorage. There is no server and no
 * network storage. Clearing site data (or Settings > Data management) removes it.
 */
const DB_KEY = 'ish.db.v2';
const SESSION_KEY = 'ish.session.v2';
const LOCK_KEY = 'ish.lock.v2';
const SCHEMA_VERSION = 2;

export interface DB {
  version: number;
  createdAt: string;
  profile: LocalProfile | null;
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

type Listener = () => void;
const listeners = new Set<Listener>();
let cache: DB | null = null;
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
    version: SCHEMA_VERSION,
    createdAt: at,
    profile: null,
    settings: defaultSettings(),
    meta: { seeded: false, createdAt: at, runToken: randomToken(20), schedulerStartedAt: null },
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

function emptyDB(): DB {
  const at = new Date().toISOString();
  const seeded = buildSeed();
  return {
    ...blankDB(),
    createdAt: at,
    meta: { seeded: true, createdAt: at, runToken: seeded.runToken, schedulerStartedAt: null },
    shortcuts: seeded.shortcuts,
    workflows: seeded.workflows,
    executions: seeded.executions,
    activities: seeded.activities,
    usage: seeded.usage,
    conversations: seeded.conversations,
    providers: seeded.providers,
    triggers: seeded.triggers,
    notes: seeded.notes,
    tasks: seeded.tasks,
    widgets: seeded.widgets,
  };
}

function normalize(raw: any): DB {
  const base = blankDB();
  if (!raw || typeof raw !== 'object') return base;
  const db: DB = {
    ...base,
    ...raw,
    version: SCHEMA_VERSION,
    settings: { ...base.settings, ...(raw.settings || {}) },
    meta: { ...base.meta, ...(raw.meta || {}) },
    providers: { ...base.providers, ...(raw.providers || {}) },
    widgets: Array.isArray(raw.widgets) && raw.widgets.length ? raw.widgets : base.widgets,
    vault: Array.isArray(raw.vault) ? raw.vault : [],
    clipboard: Array.isArray(raw.clipboard) ? raw.clipboard : [],
    triggers: Array.isArray(raw.triggers) ? raw.triggers : [],
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    device: { ...base.device, ...(raw.device || {}) },
  };
  // collections that must be arrays
  for (const k of ['shortcuts', 'workflows', 'executions', 'activities', 'usage', 'conversations'] as const) {
    if (!Array.isArray((db as any)[k])) (db as any)[k] = [];
  }
  // Phase 2: provider keys live in .env, never in localStorage. Drop any
  // apiKey/keyLast4 left over from an older build's stored provider docs.
  for (const doc of Object.values(db.providers)) {
    delete (doc as any).apiKey;
    delete (doc as any).keyLast4;
  }
  return db;
}

function read(): DB {
  if (cache) return cache;
  try {
    const text = localStorage.getItem(DB_KEY);
    if (text) cache = normalize(JSON.parse(text));
    else {
      cache = emptyDB();
      persist(cache);
    }
  } catch (e) {
    console.error('Could not read local database; starting a new one.', e);
    cache = emptyDB();
  }
  return cache;
}

function persist(next: DB) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(next));
  } catch (e: any) {
    if (e?.name === 'QuotaExceededError' || /quota/i.test(String(e?.message))) {
      throw new Error('Browser storage is full. Export a backup, then remove demo data, clipboard history or executions in Settings.');
    }
    throw e;
  }
}

function save() {
  const data = read();
  persist(data);
  emit();
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== DB_KEY) return;
    cache = null;
    emit();
  });
}

/* ------------------------------- auth ---------------------------------- */

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

async function derivePasscodeHash(passcode: string, salt: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto is not available. Open the app over HTTPS or localhost, or skip the passcode.');
  }
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(passcode), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(salt), iterations: 120000, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return b64(new Uint8Array(bits));
}

export async function createProfile(email: string, passcode: string): Promise<LocalProfile> {
  const salt = randomToken(16);
  const passcodeHash = passcode ? await derivePasscodeHash(passcode, salt) : '';
  const profile: LocalProfile = { email: email.trim() || 'local@iphone-smart-hub', passcodeHash, passcodeSalt: salt, createdAt: new Date().toISOString() };
  const data = read();
  data.profile = profile;
  save();
  setUnlocked(true);
  return profile;
}

export async function verifyPasscode(passcode: string): Promise<boolean> {
  const data = read();
  const p = data.profile;
  if (!p) return false;
  if (!p.passcodeHash) return true;
  const hash = await derivePasscodeHash(passcode, p.passcodeSalt);
  return hash === p.passcodeHash;
}

export function hasPasscode(): boolean {
  return !!read().profile?.passcodeHash;
}

export function isUnlocked(): boolean {
  if (sessionStorage.getItem(SESSION_KEY) === '1') return true;
  if (localStorage.getItem(LOCK_KEY) === '1') return false;
  return !hasPasscode();
}

export function setUnlocked(v: boolean) {
  if (v) {
    sessionStorage.setItem(SESSION_KEY, '1');
    localStorage.setItem(LOCK_KEY, '0');
  } else {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.setItem(LOCK_KEY, '1');
  }
  emit();
}

/* ------------------------------- helpers ------------------------------- */

function log(type: string, message: string, meta: Record<string, any> = {}, source: 'user' | 'demo' = 'user') {
  const data = read();
  data.activities.push({ id: uid(), ts: new Date().toISOString(), type, message, meta, source });
  if (data.activities.length > 2000) data.activities = data.activities.slice(-2000);
  save();
}

function trackUsage(providerId: string, kind: string, ok: boolean) {
  const data = read();
  data.usage.push({ id: uid(), ts: new Date().toISOString(), providerId, kind, ok, source: 'user' });
  if (data.usage.length > 5000) data.usage = data.usage.slice(-5000);
  save();
}

function removeWhere<K extends CollectionName>(collection: K, predicate: (x: DB[K][number]) => boolean): number {
  const data = read();
  const before = (data[collection] as any[]).length;
  (data as any)[collection] = (data[collection] as any[]).filter((x) => !predicate(x));
  save();
  return before - (data[collection] as any[]).length;
}

/* -------------------------------- API ---------------------------------- */

export const db = {
  get data(): DB {
    return read();
  },
  get version() {
    return version;
  },
  save,
  subscribe,
  log,
  trackUsage,
  removeWhere,
  uid,

  get<K extends CollectionName>(collection: K, id: string): DB[K][number] | undefined {
    return (read()[collection] as any[]).find((x) => x.id === id);
  },
  list<K extends CollectionName>(collection: K): DB[K][number][] {
    return read()[collection] as DB[K][number][];
  },
  insert<K extends CollectionName>(collection: K, doc: DB[K][number]): DB[K][number] {
    (read()[collection] as any[]).push(doc);
    save();
    return doc;
  },
  update<K extends CollectionName>(collection: K, id: string, patch: Partial<DB[K][number]>): DB[K][number] | null {
    const data = read();
    const arr = data[collection] as any[];
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return null;
    arr[i] = { ...arr[i], ...patch };
    save();
    return arr[i];
  },
  remove<K extends CollectionName>(collection: K, id: string): boolean {
    const data = read();
    const arr = data[collection] as any[];
    const i = arr.findIndex((x) => x.id === id);
    if (i < 0) return false;
    arr.splice(i, 1);
    save();
    return true;
  },

  get settings(): Settings {
    return read().settings;
  },
  patchSettings(patch: Partial<Settings>): Settings {
    const data = read();
    data.settings = { ...data.settings, ...patch };
    save();
    return data.settings;
  },
  get meta(): LocalMeta {
    return read().meta;
  },
  patchMeta(patch: Partial<LocalMeta>): LocalMeta {
    const data = read();
    data.meta = { ...data.meta, ...patch };
    save();
    return data.meta;
  },
  get device(): DeviceProfile {
    return read().device;
  },
  patchDevice(patch: Partial<DeviceProfile>): DeviceProfile {
    const data = read();
    data.device = { ...data.device, ...patch };
    save();
    return data.device;
  },
  get profile(): LocalProfile | null {
    return read().profile;
  },
  setProfile(profile: LocalProfile | null) {
    read().profile = profile;
    save();
  },

  get activities(): Activity[] { return read().activities; },
  get clipboard(): ClipboardEntry[] { return read().clipboard; },
  get notes(): Note[] { return read().notes; },
  get shortcuts(): Shortcut[] { return read().shortcuts; },
  get tasks(): Task[] { return read().tasks; },
  get triggers(): TriggerRule[] { return read().triggers; },
  get vault(): VaultEntry[] { return read().vault; },
  get widgets(): WidgetConfig[] { return read().widgets; },
  get workflows(): Workflow[] { return read().workflows; },

  clear(target: 'demo' | 'history' | 'activities' | 'conversations' | 'clipboard' | 'notes' | 'tasks' | 'vault'): Record<string, number> {
    const removed: Record<string, number> = {};
    if (target === 'demo') {
      for (const c of ['shortcuts', 'workflows', 'executions', 'activities', 'usage', 'conversations', 'triggers', 'notes', 'tasks'] as CollectionName[]) {
        removed[c] = removeWhere(c, (x: any) => x.source === 'demo');
      }
      // widgets are configuration, not demo data
    }
    if (target === 'history') removed.executions = removeWhere('executions', () => true);
    if (target === 'activities') removed.activities = removeWhere('activities', () => true);
    if (target === 'conversations') removed.conversations = removeWhere('conversations', () => true);
    if (target === 'clipboard') removed.clipboard = removeWhere('clipboard', () => true);
    if (target === 'notes') removed.notes = removeWhere('notes', () => true);
    if (target === 'tasks') removed.tasks = removeWhere('tasks', () => true);
    if (target === 'vault') {
      const data = read();
      removed.vault = data.vault.length;
      data.vault = [];
      data.vaultCheck = null;
      save();
    }
    if (Object.keys(removed).length) log('data.clear', `Cleared ${target}`, removed);
    return removed;
  },

  exportAll() {
    const data = read();
    return {
      format: 'iphone-smart-hub/export@2',
      mode: 'client-only',
      exportedAt: new Date().toISOString(),
      settings: data.settings,
      shortcuts: data.shortcuts,
      workflows: data.workflows,
      executions: data.executions,
      activities: data.activities,
      usage: data.usage,
      conversations: data.conversations,
      triggers: data.triggers,
      notes: data.notes,
      tasks: data.tasks,
      widgets: data.widgets,
      clipboard: data.clipboard,
      vault: data.vault,
      vaultCheck: data.vaultCheck,
      device: data.device,
      // API keys are never exported (they live in .env, not in this data).
      providers: Object.values(data.providers).map(({ id, name, model, baseUrl, enabled }) => ({ id, name, model, baseUrl, enabled })),
    };
  },

  importAll(raw: any): { imported: Record<string, number> } {
    if (!raw || typeof raw !== 'object') throw new Error('Not a valid backup file');
    const data = read();
    const imported: Record<string, number> = {};
    const merge = <T extends { id: string }>(target: T[], incoming: any, label: string) => {
      if (!Array.isArray(incoming)) return;
      const map = new Map(target.map((x) => [x.id, x]));
      let n = 0;
      for (const item of incoming) {
        if (!item || typeof item !== 'object' || !item.id) continue;
        map.set(item.id, item);
        n++;
      }
      imported[label] = n;
      return [...map.values()];
    };
    data.shortcuts = merge(data.shortcuts, raw.shortcuts, 'shortcuts') ?? data.shortcuts;
    data.workflows = merge(data.workflows, raw.workflows, 'workflows') ?? data.workflows;
    data.executions = merge(data.executions, raw.executions, 'executions') ?? data.executions;
    data.activities = merge(data.activities, raw.activities, 'activities') ?? data.activities;
    data.usage = merge(data.usage, raw.usage, 'usage') ?? data.usage;
    data.conversations = merge(data.conversations, raw.conversations, 'conversations') ?? data.conversations;
    data.triggers = merge(data.triggers, raw.triggers, 'triggers') ?? data.triggers;
    data.notes = merge(data.notes, raw.notes, 'notes') ?? data.notes;
    data.tasks = merge(data.tasks, raw.tasks, 'tasks') ?? data.tasks;
    data.clipboard = merge(data.clipboard, raw.clipboard, 'clipboard') ?? data.clipboard;
    data.vault = merge(data.vault, raw.vault, 'vault') ?? data.vault;
    if (Array.isArray(raw.widgets) && raw.widgets.length) data.widgets = raw.widgets;
    if (raw.settings && typeof raw.settings === 'object') data.settings = { ...data.settings, ...raw.settings };
    if (raw.vaultCheck && typeof raw.vaultCheck === 'object') data.vaultCheck = raw.vaultCheck;
    if (raw.device && typeof raw.device === 'object') data.device = { ...data.device, ...raw.device };
    if (Array.isArray(raw.providers)) {
      for (const p of raw.providers) {
        if (!p || typeof p !== 'object' || !p.id) continue;
        const cur = data.providers[p.id];
        if (!cur) continue;
        const { apiKey: _ignoredKey, keyLast4: _ignoredLast4, ...safe } = p;
        data.providers[p.id] = { ...cur, ...safe };
      }
    }
    save();
    log('data.import', `Imported backup (${Object.values(imported).reduce((a, b) => a + b, 0)} records)`, imported);
    return { imported };
  },

  resetAll() {
    try {
      localStorage.removeItem(DB_KEY);
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(LOCK_KEY);
    } catch {
      /* ignore */
    }
    cache = emptyDB();
    persist(cache);
    emit();
  },

  async storageEstimate() {
    let bytes = 0;
    try {
      bytes = new Blob([localStorage.getItem(DB_KEY) || '']).size;
    } catch {
      /* ignore */
    }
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
    return { bytes, quota, usage };
  },
};

export function defaultWidgets(): WidgetConfig[] {
  return DEFAULT_WIDGETS.map((w) => ({ ...w }));
}

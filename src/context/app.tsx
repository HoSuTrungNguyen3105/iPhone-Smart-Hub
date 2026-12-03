import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import { clearDbCache, db, hydrateDb } from '../lib/db';
import type { Meta, Settings } from '../lib/types';
import { setTimezone } from '../lib/utils';
import { checkUrlTrigger, startScheduler } from '../lib/scheduler';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

type ToastKind = 'ok' | 'err' | 'info';
interface ToastItem { id: number; kind: ToastKind; text: string }

export interface SessionUser {
  email: string;
  name: string;
  role: 'admin' | 'user';
}

interface Ctx {
  user: SessionUser | null;
  booting: boolean;
  meta: Meta | null;
  settings: Settings | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, role: 'admin' | 'user') => Promise<void>;
  logout: () => Promise<void>;
  refreshMeta: () => Promise<void>;
  saveSettings: (patch: Partial<Settings>) => Promise<void>;
  toast: (text: string, kind?: ToastKind) => void;
}
const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

function applyTheme(theme: Settings['theme'] | undefined) {
  const resolved = theme === 'system' || !theme ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = resolved;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0a0b0d' : '#f4f6f8');
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const urlTriggerChecked = useRef(false);

  const toast = useCallback((text: string, kind: ToastKind = 'ok') => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 7000 : 3600);
  }, []);

  const loadSession = useCallback(async () => {
    await hydrateDb();
    const [m, s] = await Promise.all([api.get<Meta>('/meta'), api.get<Settings>('/settings')]);
    setMeta(m);
    setSettings(s);
    setTimezone(s.timezone);
    applyTheme(s.theme);
    db.patchDevice({ lastConnectedAt: new Date().toISOString() });
  }, []);

  const finishLogin = useCallback(async (u: SessionUser) => {
    await loadSession();
    setUser(u);
  }, [loadSession]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      clearDbCache();
    });
    (async () => {
      try {
        const me = await api.get<SessionUser>('/auth/me');
        await finishLogin(me);
      } catch {
        setUser(null); // chưa đăng nhập (hoặc server chưa chạy) → hiện màn Login
      } finally {
        setBooting(false);
      }
    })();
  }, [finishLogin]);

  useEffect(() => {
    if (settings?.theme !== 'system') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const fn = () => applyTheme('system');
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [settings?.theme]);

  // In-app scheduler (runs only while the dashboard is open) + URL trigger.
  useEffect(() => {
    if (!user) return;
    const stop = startScheduler();
    if (!urlTriggerChecked.current) {
      urlTriggerChecked.current = true;
      checkUrlTrigger()
        .then((r) => {
          if (r) toast(`Ran "${r.workflow.name}" from the trigger URL (${r.execution.status})`, r.execution.status === 'success' ? 'ok' : 'err');
        })
        .catch((e) => toast(e?.message || 'Trigger failed', 'err'));
    }
    return stop;
  }, [user, toast]);

  const value = useMemo<Ctx>(
    () => ({
      user, booting, meta, settings, toast,
      login: async (email, password) => {
        const r = await api.post<SessionUser>('/auth/login', { email: email.trim(), password });
        await finishLogin(r);
      },
      register: async (name, email, password, role) => {
        const r = await api.post<SessionUser>('/auth/register', { name: name.trim(), email: email.trim(), password, role });
        await finishLogin(r);
      },
      logout: async () => {
        try {
          await api.post('/auth/logout');
        } catch {
          /* cookie may already be gone */
        }
        clearDbCache();
        setUser(null);
        setMeta(null);
        setSettings(null);
      },
      refreshMeta: async () => setMeta(await api.get<Meta>('/meta')),
      saveSettings: async (patch) => {
        const next = await api.put<Settings>('/settings', patch);
        setSettings(next);
        db.patchSettings(patch);
        setTimezone(next.timezone);
        applyTheme(next.theme);
      },
    }),
    [user, booting, meta, settings, toast, finishLogin],
  );

  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-[min(92vw,360px)] flex-col gap-2 safe-bottom">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto flex animate-pop items-start gap-2.5 rounded-lg border border-line bg-panel/95 px-3.5 py-3 text-sm shadow-2xl backdrop-blur">
            {t.kind === 'ok' ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-good" /> : t.kind === 'err' ? <AlertTriangle size={16} className="mt-0.5 shrink-0 text-bad" /> : <Info size={16} className="mt-0.5 shrink-0 text-info" />}
            <span className="flex-1 break-words">{t.text}</span>
            <button className="text-mute hover:text-ink" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="Dismiss"><X size={14} /></button>
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  );
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import { createProfile, db, hasPasscode, isUnlocked, setUnlocked, verifyPasscode } from '../lib/db';
import type { Meta, Settings } from '../lib/types';
import { setTimezone } from '../lib/utils';
import { checkUrlTrigger, startScheduler } from '../lib/scheduler';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

type ToastKind = 'ok' | 'err' | 'info';
interface ToastItem { id: number; kind: ToastKind; text: string }

interface Ctx {
  user: { email: string } | null;
  booting: boolean;
  meta: Meta | null;
  settings: Settings | null;
  login: (email: string, password: string) => Promise<void>;
  setupWorkspace: (displayName: string, passcode: string, email?: string) => Promise<void>;
  unlock: (passcode: string) => Promise<void>;
  enterWithoutPasscode: () => Promise<void>;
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
  const [user, setUser] = useState<{ email: string } | null>(null);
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
    const [m, s] = await Promise.all([api.get<Meta>('/meta'), api.get<Settings>('/settings')]);
    setMeta(m);
    setSettings(s);
    setTimezone(s.timezone);
    applyTheme(s.theme);
    db.patchDevice({ lastConnectedAt: new Date().toISOString() });
  }, []);

  const finishLogin = useCallback(async (email: string) => {
    setUser({ email });
    await loadSession();
  }, [loadSession]);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    (async () => {
      try {
        const profile = db.profile;
        if (profile && isUnlocked()) {
          setUser({ email: profile.email });
          await loadSession();
        }
      } catch (e: any) {
        toast(e?.message || 'Could not open the local database', 'err');
      } finally {
        setBooting(false);
      }
    })();
  }, [loadSession, toast]);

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
        if (!db.profile) {
          const profile = await createProfile(email || 'local@iphone-smart-hub', password);
          await api.put('/settings', { displayName: email ? email.split('@')[0].slice(0, 40) : 'Admin' });
          db.log('auth.setup', 'Created the local workspace');
          await finishLogin(profile.email);
          return;
        }
        if (!(await verifyPasscode(password))) throw new Error('Wrong passcode');
        setUnlocked(true);
        db.log('auth.login', 'Unlocked the local workspace');
        await finishLogin(db.profile!.email);
      },
      setupWorkspace: async (displayName, passcode, email) => {
        const profile = await createProfile(email || 'local@iphone-smart-hub', passcode);
        await api.put('/settings', { displayName: displayName.trim() || 'Admin' });
        db.log('auth.setup', 'Created the local workspace');
        await finishLogin(profile.email);
      },
      unlock: async (passcode) => {
        if (!(await verifyPasscode(passcode))) throw new Error('Wrong passcode');
        setUnlocked(true);
        db.log('auth.login', 'Unlocked the local workspace');
        await finishLogin(db.profile!.email);
      },
      enterWithoutPasscode: async () => {
        if (hasPasscode()) throw new Error('This workspace has a passcode');
        setUnlocked(true);
        await finishLogin(db.profile?.email || 'local@iphone-smart-hub');
      },
      logout: async () => {
        setUnlocked(false);
        setUser(null);
      },
      refreshMeta: async () => setMeta(await api.get<Meta>('/meta')),
      saveSettings: async (patch) => {
        const next = await api.put<Settings>('/settings', patch);
        setSettings(next);
        setTimezone(next.timezone);
        applyTheme(next.theme);
      },
    }),
    [user, booting, meta, settings, toast, loadSession, finishLogin],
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

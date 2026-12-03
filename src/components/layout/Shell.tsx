import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronsLeft, ChevronsRight, LogOut, Menu as MenuIcon, Plus, Search, Wand2, Smartphone, Workflow, X, CornerDownLeft, Moon, Sun, StickyNote, SlidersHorizontal, HardDrive } from 'lucide-react';
import { NAV } from './nav';
import { useApp } from '../../context/app';
import { api } from '../../lib/api';
import { useFetch } from '../../lib/hooks';
import { cx, fmtToday, timeAgo } from '../../lib/utils';
import type { Activity, Shortcut, Workflow as Wf } from '../../lib/types';
import { Badge, Loading, Modal } from '../ui';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="15" fill="rgb(var(--panel))" stroke="rgb(var(--line))" />
      <g stroke="rgb(var(--accent))" strokeWidth="2.2" fill="none"><path d="M32 32V14M32 32l15.6 9M32 32 16.4 41" /><circle cx="32" cy="14" r="4.5" fill="rgb(var(--panel))" /><circle cx="47.6" cy="41" r="4.5" fill="rgb(var(--panel))" /><circle cx="16.4" cy="41" r="4.5" fill="rgb(var(--panel))" /></g>
      <circle cx="32" cy="32" r="6.5" fill="rgb(var(--accent))" />
    </svg>
  );
}

function Sidebar({ collapsed, onToggle, onNavigate, drawer }: { collapsed: boolean; onToggle?: () => void; onNavigate?: () => void; drawer?: boolean }) {
  const { user, logout, settings } = useApp();
  const c = collapsed && !drawer;
  return (
    <div className="flex h-full flex-col">
      <div className={cx('flex h-14 shrink-0 items-center gap-2.5 border-b border-line/70 px-3.5', c && 'justify-center px-0')}>
        <Logo />
        {!c && (
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm font-semibold">iPhone Smart Hub</div>
            <div className="text-[10px] uppercase tracking-widest text-mute">AI control center</div>
          </div>
        )}
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Main navigation">
        {NAV.map((g) => (
          <div key={g.title} className="mb-4">
            {!c ? <div className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-widest text-mute/80">{g.title}</div> : <div className="mx-3 mb-1 h-px bg-line/70" />}
            {g.items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={onNavigate} title={c ? i.label : undefined}
                className={({ isActive }) => cx('group relative mb-0.5 flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition', c && 'justify-center px-0', isActive ? 'bg-accent/10 text-accent' : 'text-mute hover:bg-line/40 hover:text-ink')}>
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded bg-accent" />}
                    <i.icon size={17} className="shrink-0" />
                    {!c && <span className="flex-1 truncate">{i.label}</span>}
                    {c && (
                      <span role="tooltip" className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-line bg-panel px-2 py-1 text-xs text-ink opacity-0 shadow-xl transition group-hover:opacity-100 group-focus-visible:opacity-100">
                        {i.label}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-line/70 p-2 safe-bottom">
        <div className={cx('flex items-center gap-2.5 rounded-md p-1.5', c && 'justify-center')}>
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent/15 text-xs font-semibold text-accent">{(settings?.displayName || user?.email || 'A').slice(0, 1).toUpperCase()}</div>
          {!c && (
            <>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium">{settings?.displayName || user?.name || 'Admin'}</span>
                  {user && <Badge tone={user.role === 'admin' ? 'accent' : 'mute'}>{user.role === 'admin' ? 'Admin' : 'User'}</Badge>}
                </div>
                <div className="truncate text-[11px] text-mute">{user?.email}</div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={15} /></button>
            </>
          )}
        </div>
        {onToggle && (
          <button onClick={onToggle} className={cx('btn btn-ghost mt-1 w-full justify-start gap-2 text-mute', c && 'justify-center')} aria-label={c ? 'Expand sidebar' : 'Collapse sidebar'} title={c ? 'Expand sidebar' : 'Collapse sidebar'}>
            {c ? <ChevronsRight size={16} /> : <><ChevronsLeft size={16} /> <span className="text-xs">Collapse</span></>}
          </button>
        )}
      </div>
    </div>
  );
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [data, setData] = useState<{ sc: Shortcut[]; wf: Wf[] }>({ sc: [], wf: [] });
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open) return;
    setQ(''); setSel(0);
    setTimeout(() => input.current?.focus(), 30);
    Promise.all([api.get<Shortcut[]>('/shortcuts'), api.get<Wf[]>('/workflows')]).then(([sc, wf]) => setData({ sc, wf })).catch(() => {});
  }, [open]);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    const pages = NAV.flatMap((g) => g.items.map((i) => ({ kind: 'Page', label: i.label, to: i.to })));
    const all = [
      ...pages,
      ...data.sc.map((x) => ({ kind: 'Shortcut', label: x.name, to: '/shortcuts?q=' + encodeURIComponent(x.name) })),
      ...data.wf.map((x) => ({ kind: 'Workflow', label: x.name, to: `/workflows/${x.id}` })),
    ];
    return (s ? all.filter((r) => r.label.toLowerCase().includes(s)) : all.slice(0, 8)).slice(0, 12);
  }, [q, data]);
  const go = (to: string) => { onClose(); nav(to); };
  return (
    <Modal open={open} onClose={onClose} title="Search">
      <div className="relative">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
        <input ref={input} className="field pl-9" placeholder="Search pages, shortcuts, workflows…" value={q} onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, results.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
            if (e.key === 'Enter' && results[sel]) go(results[sel].to);
          }} />
      </div>
      <ul className="mt-3 space-y-0.5">
        {results.map((r, i) => (
          <li key={r.kind + r.label + i}>
            <button onClick={() => go(r.to)} onMouseEnter={() => setSel(i)} className={cx('flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm', i === sel ? 'bg-accent/10 text-accent' : 'hover:bg-line/40')}>
              <span className="truncate">{r.label}</span>
              <span className="flex items-center gap-2 text-[11px] text-mute">{r.kind}{i === sel && <CornerDownLeft size={12} />}</span>
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-6 text-center text-sm text-mute">No results</li>}
      </ul>
    </Modal>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Activity[]>([]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    api.get<Activity[]>('/activities?limit=8').then(setItems).catch(() => {});
    const fn = (e: MouseEvent | TouchEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', fn); document.addEventListener('touchstart', fn);
    return () => { document.removeEventListener('mousedown', fn); document.removeEventListener('touchstart', fn); };
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost px-2" onClick={() => setOpen((o) => !o)} aria-label="Recent activity" title="Recent activity"><Bell size={17} /></button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-[min(92vw,340px)] animate-pop overflow-hidden rounded-xl border border-line bg-panel shadow-2xl">
          <div className="border-b border-line px-3 py-2 text-xs font-semibold text-mute">Recent activity <span className="font-normal">(in-app log, not iOS push)</span></div>
          <ul className="max-h-80 overflow-y-auto">
            {items.map((a) => (
              <li key={a.id} className="border-b border-line/50 px-3 py-2.5 text-sm last:border-0">
                <div className="flex items-start justify-between gap-2"><span className="break-words">{a.message}</span>{a.source === 'demo' && <Badge tone="warn">DEMO</Badge>}</div>
                <div className="mt-0.5 text-[11px] text-mute">{timeAgo(a.ts)}</div>
              </li>
            ))}
            {items.length === 0 && <li className="px-3 py-6 text-center text-sm text-mute">Nothing yet</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function QuickAction() {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const fn = (e: MouseEvent | TouchEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', fn); document.addEventListener('touchstart', fn);
    return () => { document.removeEventListener('mousedown', fn); document.removeEventListener('touchstart', fn); };
  }, [open]);
  const items = [
    { icon: <Wand2 size={15} />, label: 'Generate workflow with AI', to: '/composer' },
    { icon: <Workflow size={15} />, label: 'New blank workflow', to: '/workflows/new' },
    { icon: <Smartphone size={15} />, label: 'New shortcut', to: '/shortcuts?new=1' },
    { icon: <StickyNote size={15} />, label: 'New note or task', to: '/notes?new=1' },
    { icon: <SlidersHorizontal size={15} />, label: 'Add a trigger rule', to: '/triggers?new=1' },
  ];
  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-primary" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}><Plus size={16} /><span className="hidden sm:inline">Quick action</span></button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1 w-64 animate-pop overflow-hidden rounded-xl border border-line bg-panel py-1 shadow-2xl">
          {items.map((i) => (
            <button key={i.to} role="menuitem" className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-sm hover:bg-line/50" onClick={() => { setOpen(false); nav(i.to); }}>{i.icon}{i.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Shell() {
  const { settings, saveSettings, user } = useApp();
  const loc = useLocation();
  const nav = useNavigate();
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('ish.sidebar') === '1'; } catch { return false; } });
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const shortcuts = useFetch<Shortcut[]>('/shortcuts');

  useEffect(() => { try { localStorage.setItem('ish.sidebar', collapsed ? '1' : '0'); } catch { /* private mode */ } }, [collapsed]);
  useEffect(() => setDrawer(false), [loc.pathname]);
  useEffect(() => {
    const fn = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); } };
    document.addEventListener('keydown', fn);
    return () => document.removeEventListener('keydown', fn);
  }, []);

  useEffect(() => {
    const list = shortcuts.data ?? [];
    const fn = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mods = {
        ctrl: e.ctrlKey || e.metaKey,
        shift: e.shiftKey,
        alt: e.altKey,
      };
      for (const s of list) {
        if (!s.hotkey || s.status !== 'active') continue;
        const parts = s.hotkey.toLowerCase().split('+').map((p) => p.trim());
        const wantsCtrl = parts.includes('ctrl') || parts.includes('cmd');
        const wantsShift = parts.includes('shift');
        const wantsAlt = parts.includes('alt');
        const baseKey = parts.find((p) => p !== 'ctrl' && p !== 'cmd' && p !== 'shift' && p !== 'alt');
        if (!baseKey) continue;
        if (mods.ctrl !== wantsCtrl) continue;
        if (mods.shift !== wantsShift) continue;
        if (mods.alt !== wantsAlt) continue;
        if (key !== baseKey) continue;
        e.preventDefault();
        void api.post(`/shortcuts/${s.id}/run`, {}).then(() => {
          nav(`/shortcuts?run=${encodeURIComponent(s.name)}`);
        });
      }
    };
    document.addEventListener('keydown', fn);
    return () => document.removeEventListener('keydown', fn);
  }, [shortcuts.data, nav]);

  const dark = document.documentElement.dataset.theme === 'dark';
  return (
    <div className="flex h-full">
      {/* Desktop sidebar */}
      <aside className={cx('glass fixed inset-y-0 left-0 z-30 hidden border-y-0 border-l-0 transition-[width] duration-200 md:block', collapsed ? 'w-[68px]' : 'w-64')}>
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </aside>

      {/* Mobile drawer */}
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-[82vw] max-w-72 animate-slide-in border-r border-line bg-panel safe-top">
            <button className="btn btn-ghost btn-sm absolute right-2 top-2.5 z-10" onClick={() => setDrawer(false)} aria-label="Close menu"><X size={17} /></button>
            <Sidebar collapsed={false} drawer onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <div className={cx('flex min-w-0 flex-1 flex-col transition-[padding] duration-200', collapsed ? 'md:pl-[68px]' : 'md:pl-64')}>
        <header className="glass sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-x-0 border-t-0 px-3 safe-top sm:px-5">
          <button className="btn btn-ghost px-2 md:hidden" onClick={() => setDrawer(true)} aria-label="Open menu"><MenuIcon size={19} /></button>
          <div className="hidden min-w-0 flex-1 lg:block leading-tight">
            <div className="truncate text-sm font-medium">Welcome back, {settings?.displayName || user?.email.split('@')[0]}</div>
            <div className="text-xs text-mute">{fmtToday()}</div>
          </div>
          <button onClick={() => setSearch(true)} className="btn flex-1 justify-start gap-2 text-mute lg:max-w-xs lg:flex-none" aria-label="Search">
            <Search size={15} /><span className="flex-1 truncate text-left text-sm font-normal">Search…</span><span className="kbd hidden sm:inline">Ctrl K</span>
          </button>
          <div className="ml-auto flex items-center gap-1 lg:ml-0">
            <Badge tone="info" className="hidden xl:inline-flex" title="All data is stored on the server (MongoDB)."><HardDrive size={10} /> Server</Badge>
            <button className="btn btn-ghost px-2" title="Toggle theme" aria-label="Toggle theme" onClick={() => saveSettings({ theme: dark ? 'light' : 'dark' })}>{dark ? <Sun size={17} /> : <Moon size={17} />}</button>
            <Notifications />
            <QuickAction />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-2 safe-bottom">
          {/* Route-level loading lives only inside <main>: the sidebar and header
              stay mounted when switching pages, so only the right-hand body loads. */}
          <Suspense fallback={<Loading label="Loading page…" />}>
            <div key={loc.pathname} className="animate-fade-up"><Outlet /></div>
          </Suspense>
        </main>
      </div>
      <CommandPalette open={search} onClose={() => setSearch(false)} />
    </div>
  );
}

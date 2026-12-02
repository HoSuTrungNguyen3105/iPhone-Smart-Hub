import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity as ActivityIcon, BarChart3, Bot, CalendarDays, CheckSquare, Clock, CloudSun, LayoutGrid, MonitorSmartphone,
  Send, Smartphone, Sparkles, StickyNote, Workflow as WorkflowIcon, Zap,
} from 'lucide-react';
import { useApp } from '../../context/app';
import { db } from '../../lib/db';
import { useDbVersion, useFetch, useNow } from '../../lib/hooks';
import type { DayPoint, WidgetSize, WidgetType } from '../../lib/types';
import { Badge, DemoTag, Empty, Panel, Sparkline, StatusBadge } from '../ui';
import { cx, fmtDateTime, timeAgo } from '../../lib/utils';

export const WIDGET_META: Record<WidgetType, { label: string; description: string; icon: typeof Clock }> = {
  clock: { label: 'Clock & date', description: 'Live local time in your configured time zone.', icon: Clock },
  weather: { label: 'Weather', description: 'Current conditions from Open-Meteo using browser geolocation (no API key).', icon: CloudSun },
  tasks: { label: 'Tasks', description: 'Open tasks, overdue items and the next deadlines.', icon: CheckSquare },
  calendar: { label: 'Deadlines', description: 'Upcoming task deadlines for the next 7 days.', icon: CalendarDays },
  assistant: { label: 'AI Assistant', description: 'A quick prompt box that opens the AI Assistant.', icon: Bot },
  shortcuts: { label: 'Favorite shortcuts', description: 'Your starred iPhone shortcuts.', icon: Smartphone },
  activity: { label: 'Activity', description: 'The latest events from the local activity log.', icon: ActivityIcon },
  notes: { label: 'Notes', description: 'Your most recently updated notes.', icon: StickyNote },
  quick: { label: 'Quick actions', description: 'Shortcuts to the most used tools.', icon: Zap },
  chart: { label: 'Activity chart', description: '14-day runs and AI requests as sparklines.', icon: BarChart3 },
  workflows: { label: 'Workflows', description: 'Recently updated workflows and their status.', icon: WorkflowIcon },
  device: { label: 'Device', description: 'Browser facts, PWA state and last connection.', icon: MonitorSmartphone },
};

export const WIDGET_SIZE_CLASS: Record<WidgetSize, string> = {
  sm: 'sm:col-span-6 xl:col-span-3',
  md: 'sm:col-span-6 xl:col-span-6',
  lg: 'sm:col-span-12 xl:col-span-12',
};

const WMO: Record<number, string> = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Rime fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Rain showers', 81: 'Rain showers',
  82: 'Violent rain showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail',
};

function WeatherWidget() {
  const [state, setState] = useState<{ temp: number; feels: number; wind: number; code: number; at: string } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('ish.weather.v1');
      if (raw) {
        const cached = JSON.parse(raw);
        if (Date.now() - new Date(cached.at).getTime() < 15 * 60 * 1000) setState(cached);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const load = () => {
    if (!navigator.geolocation) return setErr('Geolocation is not available in this browser.');
    setBusy(true);
    setErr('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&timezone=auto`);
          if (!res.ok) throw new Error(`Open-Meteo returned HTTP ${res.status}`);
          const json = await res.json();
          const next = {
            temp: json.current.temperature_2m,
            feels: json.current.apparent_temperature,
            wind: json.current.wind_speed_10m,
            code: json.current.weather_code,
            at: new Date().toISOString(),
          };
          setState(next);
          try { localStorage.setItem('ish.weather.v1', JSON.stringify(next)); } catch { /* ignore */ }
        } catch (e: any) {
          setErr(e.message || 'Could not load weather');
        } finally {
          setBusy(false);
        }
      },
      (e) => {
        setBusy(false);
        setErr(e.code === e.PERMISSION_DENIED ? 'Location permission was denied. Allow it in Safari settings to use this widget.' : 'Could not get your location.');
      },
      { timeout: 12000, maximumAge: 10 * 60 * 1000 },
    );
  };

  if (!state && !err) {
    return (
      <div className="flex h-full flex-col items-start justify-between gap-2">
        <p className="text-sm text-mute">Shows current conditions for your location. The browser asks for permission only when you press the button.</p>
        <button className="btn btn-sm" onClick={load} disabled={busy}>{busy ? 'Locating…' : 'Enable weather'}</button>
      </div>
    );
  }
  if (err) {
    return (
      <div className="flex h-full flex-col justify-between gap-2">
        <p className="text-xs text-warn">{err}</p>
        <button className="btn btn-sm" onClick={load} disabled={busy}>{busy ? 'Locating…' : 'Try again'}</button>
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-end gap-2">
        <span className="font-mono text-3xl font-semibold">{Math.round(state!.temp)}°C</span>
        <span className="mb-1 text-xs text-mute">feels {Math.round(state!.feels)}°</span>
      </div>
      <div className="mt-1 text-sm">{WMO[state!.code] || `Weather code ${state!.code}`}</div>
      <div className="mt-1 text-xs text-mute">Wind {Math.round(state!.wind)} km/h · updated {timeAgo(state!.at)}</div>
      <button className="btn btn-sm mt-2" onClick={load} disabled={busy}>{busy ? 'Refreshing…' : 'Refresh'}</button>
    </div>
  );
}

function AssistantWidget() {
  const nav = useNavigate();
  const [prompt, setPrompt] = useState('');
  const go = () => nav(`/assistant${prompt.trim() ? `?prompt=${encodeURIComponent(prompt.trim())}` : ''}`);
  return (
    <div className="flex h-full flex-col gap-2">
      <p className="text-sm text-mute">Ask a question or describe an automation idea. The full chat opens in AI Assistant.</p>
      <div className="mt-auto flex gap-2">
        <input className="field" value={prompt} onChange={(e) => setPrompt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} placeholder="e.g. plan my morning routine" />
        <button className="btn btn-primary" onClick={go} aria-label="Open assistant"><Send size={15} /></button>
      </div>
    </div>
  );
}

function ChartWidget() {
  const { data } = useFetch<{ analytics14: DayPoint[] }>('/dashboard');
  const days = data?.analytics14 || [];
  const runs = days.map((d) => d.execSuccess + d.execFailed);
  const ai = days.map((d) => d.aiRequests);
  return (
    <div>
      <div className="flex items-baseline justify-between"><span className="text-xs text-mute">Runs (14d)</span><span className="font-mono text-lg">{runs.reduce((a, b) => a + b, 0)}</span></div>
      <Sparkline data={runs} height={26} />
      <div className="mt-2 flex items-baseline justify-between"><span className="text-xs text-mute">AI requests (14d)</span><span className="font-mono text-lg">{ai.reduce((a, b) => a + b, 0)}</span></div>
      <Sparkline data={ai} height={26} />
    </div>
  );
}

function QuickWidget() {
  const nav = useNavigate();
  const items = [
    { icon: <Sparkles size={14} />, label: 'Clipboard AI', to: '/clipboard' },
    { icon: <StickyNote size={14} />, label: 'Notes & Tasks', to: '/notes' },
    { icon: <LayoutGrid size={14} />, label: 'Widget Builder', to: '/widgets' },
    { icon: <Zap size={14} />, label: 'Triggers & Rules', to: '/triggers' },
  ];
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map((i) => (
        <button key={i.to} className="flex flex-col items-start gap-1 rounded-lg border border-line bg-raised/40 p-2.5 text-left text-sm hover:border-accent/40 hover:bg-raised" onClick={() => nav(i.to)}>
          <span className="text-accent">{i.icon}</span>{i.label}
        </button>
      ))}
    </div>
  );
}

function WidgetBody({ type }: { type: WidgetType }) {
  const version = useDbVersion();
  const now = useNow(1000);
  const settings = db.settings;
  const tasks = useMemo(() => { void version; return db.tasks; }, [version]);
  const notes = useMemo(() => { void version; return db.notes; }, [version]);
  const shortcuts = useMemo(() => { void version; return db.shortcuts; }, [version]);
  const activities = useMemo(() => { void version; return [...db.activities].sort((a, b) => b.ts.localeCompare(a.ts)); }, [version]);
  const workflows = useMemo(() => { void version; return [...db.workflows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }, [version]);
  const openTasks = tasks.filter((t) => t.status !== 'done').sort((a, b) => (a.dueAt || '9999').localeCompare(b.dueAt || '9999'));
  const overdue = openTasks.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < Date.now());

  switch (type) {
    case 'clock': {
      const time = new Intl.DateTimeFormat(undefined, { timeZone: settings.timezone, hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now);
      const date = new Intl.DateTimeFormat(undefined, { timeZone: settings.timezone, weekday: 'long', month: 'long', day: 'numeric' }).format(now);
      return (
        <div>
          <div className="font-mono text-3xl font-semibold tabular-nums tracking-tight">{time}</div>
          <div className="mt-1 text-sm">{date}</div>
          <div className="text-xs text-mute">{settings.timezone}</div>
        </div>
      );
    }
    case 'weather': return <WeatherWidget />;
    case 'tasks':
      return (
        <div>
          <div className="flex items-baseline gap-3">
            <span className="font-mono text-3xl font-semibold">{openTasks.length}</span>
            <span className="text-xs text-mute">open</span>
            {overdue.length > 0 && <Badge tone="bad">{overdue.length} overdue</Badge>}
          </div>
          <ul className="mt-2 space-y-1.5">
            {openTasks.slice(0, 4).map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{t.title}</span>
                <span className={cx('shrink-0 text-[11px]', t.priority === 'high' ? 'text-bad' : t.priority === 'medium' ? 'text-warn' : 'text-mute')}>{t.dueAt ? fmtDateTime(t.dueAt) : t.priority}</span>
              </li>
            ))}
            {openTasks.length === 0 && <li className="text-sm text-mute">No open tasks.</li>}
          </ul>
        </div>
      );
    case 'calendar': {
      const next = openTasks.filter((t) => t.dueAt && new Date(t.dueAt).getTime() < Date.now() + 7 * 86400000).slice(0, 5);
      return (
        <ul className="space-y-2">
          {next.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-2 text-sm">
              <span className="min-w-0 truncate">{t.title}</span>
              <span className="shrink-0 text-[11px] text-mute">{fmtDateTime(t.dueAt)}</span>
            </li>
          ))}
          {next.length === 0 && <li className="text-sm text-mute">No deadlines in the next 7 days.</li>}
        </ul>
      );
    }
    case 'assistant': return <AssistantWidget />;
    case 'shortcuts': {
      const favs = shortcuts.filter((s) => s.favorite);
      return (
        <ul className="space-y-1.5">
          {favs.slice(0, 5).map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{s.name}</span><span className="shrink-0 text-[11px] text-mute">{timeAgo(s.lastUsedAt)}</span></li>
          ))}
          {favs.length === 0 && <li className="text-sm text-mute">Star a shortcut to pin it here.</li>}
        </ul>
      );
    }
    case 'activity':
      return (
        <ul className="space-y-1.5">
          {activities.slice(0, 5).map((a) => (
            <li key={a.id} className="flex items-start justify-between gap-2 text-sm"><span className="min-w-0 truncate">{a.message}</span><span className="shrink-0 text-[11px] text-mute">{timeAgo(a.ts)}</span></li>
          ))}
          {activities.length === 0 && <li className="text-sm text-mute">No activity yet.</li>}
        </ul>
      );
    case 'notes':
      return (
        <ul className="space-y-1.5">
          {notes.slice(0, 4).map((n) => (
            <li key={n.id} className="min-w-0 text-sm"><div className="truncate font-medium">{n.pinned ? '📌 ' : ''}{n.title}</div><div className="truncate text-[11px] text-mute">{n.body.replace(/\s+/g, ' ').slice(0, 90)}</div></li>
          ))}
          {notes.length === 0 && <li className="text-sm text-mute">No notes yet.</li>}
        </ul>
      );
    case 'quick': return <QuickWidget />;
    case 'chart': return <ChartWidget />;
    case 'workflows':
      return (
        <ul className="space-y-1.5">
          {workflows.slice(0, 4).map((w) => (
            <li key={w.id}><Link to={`/workflows/${w.id}`} className="flex items-center justify-between gap-2 text-sm hover:text-accent"><span className="truncate">{w.name}</span><StatusBadge status={w.status} /></Link></li>
          ))}
          {workflows.length === 0 && <li className="text-sm text-mute">No workflows yet.</li>}
        </ul>
      );
    case 'device': {
      const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
      return (
        <ul className="space-y-1.5 text-sm">
          <li className="flex justify-between"><span className="text-mute">Online</span><span className={navigator.onLine ? 'text-good' : 'text-warn'}>{navigator.onLine ? 'yes' : 'offline'}</span></li>
          <li className="flex justify-between"><span className="text-mute">Secure context</span><span className={window.isSecureContext ? 'text-good' : 'text-warn'}>{window.isSecureContext ? 'yes' : 'no'}</span></li>
          <li className="flex justify-between"><span className="text-mute">Installed PWA</span><span>{standalone ? 'yes' : 'no'}</span></li>
          <li className="flex justify-between"><span className="text-mute">Last connected</span><span className="text-mute">{timeAgo(db.device.lastConnectedAt)}</span></li>
        </ul>
      );
    }
    default:
      return <p className="text-sm text-mute">Unknown widget.</p>;
  }
}

const LINKS: Partial<Record<WidgetType, { to: string; label: string }>> = {
  tasks: { to: '/notes', label: 'Open tasks' },
  calendar: { to: '/notes', label: 'All deadlines' },
  notes: { to: '/notes', label: 'All notes' },
  shortcuts: { to: '/shortcuts', label: 'Shortcuts' },
  activity: { to: '/activity', label: 'All logs' },
  workflows: { to: '/workflows', label: 'Studio' },
  device: { to: '/device', label: 'Device' },
  chart: { to: '/analytics', label: 'Analytics' },
  assistant: { to: '/assistant', label: 'Full chat' },
};

export function WidgetBoard({ preview = false }: { preview?: boolean }) {
  const version = useDbVersion();
  const widgets = useMemo(() => {
    void version;
    return [...db.widgets].filter((w) => w.visible && WIDGET_META[w.type]).sort((a, b) => a.order - b.order);
  }, [version]);

  if (widgets.length === 0) {
    return (
      <Panel>
        <Empty icon={<LayoutGrid size={26} />} title="Your widget board is empty">
          Open the <Link className="text-accent underline" to="/widgets">Widget Builder</Link> to add widgets to this dashboard.
        </Empty>
      </Panel>
    );
  }

  return (
    <section aria-label="Custom widget board" className="grid grid-cols-1 gap-3 sm:grid-cols-12">
      {widgets.map((w) => {
        const meta = WIDGET_META[w.type];
        const Icon = meta.icon;
        const link = LINKS[w.type];
        return (
          <div key={w.id} className={cx(WIDGET_SIZE_CLASS[w.size] || WIDGET_SIZE_CLASS.md)}>
            <Panel className="h-full" title={<span className="flex items-center gap-2"><Icon size={15} className="text-accent" />{meta.label}</span>}
              action={link ? <Link to={link.to} className="text-xs text-accent hover:underline">{link.label}</Link> : undefined}>
              <WidgetBody type={w.type} />
            </Panel>
          </div>
        );
      })}
      {preview && <div className="sm:col-span-12 text-center text-xs text-mute">Live preview · changes are saved instantly</div>}
    </section>
  );
}

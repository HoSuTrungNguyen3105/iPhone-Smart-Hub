import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Activity as ActivityIcon, ArrowDownRight, ArrowUpRight, Bot, CheckCheck, ClipboardList, MessageSquare, Plus, Smartphone, Sparkles, Star, StickyNote, TrendingUp, Wand2, Workflow as WorkflowIcon, Wifi, Download, Globe, Lock, LayoutGrid } from 'lucide-react';
import { useFetch, useChartColors } from '../lib/hooks';
import type { Dashboard as D, StatBlock } from '../lib/types';
import { Badge, DemoTag, Empty, ErrorBox, Loading, PageHeader, Panel, Sparkline, StatusBadge } from '../components/ui';
import { WidgetBoard } from '../components/widgets/WidgetBoard';
import { fmtDay, timeAgo } from '../lib/utils';
import { useApp } from '../context/app';

function Delta({ v }: { v: number | null }) {
  if (v === null) return <span className="text-xs text-mute">no prior data</span>;
  const up = v >= 0;
  return <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${up ? 'text-good' : 'text-bad'}`}>{up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(v)}% <span className="font-normal text-mute">vs prev 30d</span></span>;
}

function Stat({ label, icon, s, sub, color }: { label: string; icon: React.ReactNode; s: StatBlock; sub: string; color: string }) {
  return (
    <div className="flex flex-col gap-1.5 p-4">
      <div className="flex items-center justify-between text-xs text-mute"><span className="flex items-center gap-1.5">{icon}{label}</span>{s.demo > 0 && <DemoTag label={s.demo === s.value ? 'DEMO' : `${s.demo} DEMO`} />}</div>
      <div className="font-mono text-3xl font-semibold tabular-nums tracking-tight">{s.value}</div>
      <div className="flex items-center justify-between gap-2"><span className="truncate text-xs text-mute">{sub}</span></div>
      {s.spark ? <Sparkline data={s.spark} color={color} /> : <div className="h-7" />}
      {s.delta !== undefined && s.spark && <Delta v={s.delta} />}
    </div>
  );
}

function DeviceStatus() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
  const rows: [string, string, 'good' | 'warn' | 'mute'][] = [
    ['Browser online', navigator.onLine ? 'Yes' : 'Offline', navigator.onLine ? 'good' : 'warn'],
    ['Secure context (HTTPS)', window.isSecureContext ? 'Yes' : 'No – PWA/crypto need HTTPS', window.isSecureContext ? 'good' : 'warn'],
    ['This device is an iPhone/iPad', ios ? 'Yes' : 'No (desktop/other)', 'mute'],
    ['Installed as PWA (Home Screen)', standalone ? 'Yes' : 'No', standalone ? 'good' : 'mute'],
  ];
  return (
    <Panel title="Device connection" action={<Badge tone="info">browser facts only</Badge>}>
      <ul className="space-y-2 text-sm">
        {rows.map(([k, v, t]) => (
          <li key={k} className="flex items-center justify-between gap-3"><span className="text-mute">{k}</span><span className={t === 'good' ? 'text-good' : t === 'warn' ? 'text-warn' : ''}>{v}</span></li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-mute">A website cannot see your iPhone's battery, Wi-Fi or apps. The real link is a Shortcut or Personal Automation that opens this app's trigger URL. <Link to="/device" className="text-accent hover:underline">Open Device Connection</Link> for the exact steps.</p>
    </Panel>
  );
}

export default function Dashboard() {
  const { data, error, loading, reload } = useFetch<D>('/dashboard');
  const { meta } = useApp();
  const nav = useNavigate();
  const c = useChartColors();
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error || 'No data'} onRetry={reload} />;
  const { stats } = data;
  const chart = data.analytics14.map((d) => ({ ...d, day: fmtDay(d.date) }));
  const tip = { contentStyle: { background: c.panel, border: `1px solid ${c.line}`, borderRadius: 8, fontSize: 12, color: c.ink }, cursor: { fill: c.line, opacity: 0.25 } };

  return (
    <>
      <PageHeader title="Dashboard" crumbs={[{ label: 'Overview' }, { label: 'Dashboard' }]}
        actions={<><Link className="btn" to="/shortcuts?new=1"><Plus size={15} /> Shortcut</Link><Link className="btn btn-primary" to="/composer"><Wand2 size={15} /> Compose with AI</Link></>} />

      {meta?.hasDemo && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-sm">
          <DemoTag /> <span>Some numbers below come from sample data shipped with the app. Items tagged DEMO are not yours.</span>
          <Link to="/settings?tab=data" className="ml-auto text-warn underline underline-offset-2">Remove demo data</Link>
        </div>
      )}

      <section className="glass mb-4 grid grid-cols-2 divide-line/70 overflow-hidden rounded-xl lg:grid-cols-4 lg:divide-x [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-line/70 lg:[&>*:nth-child(-n+2)]:border-b-0 [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-line/70 lg:[&>*:nth-child(odd)]:border-r-0">
        <Stat label="Total Shortcuts" icon={<Smartphone size={13} />} s={stats.shortcuts} sub="saved in this app" color={c.info} />
        <Stat label="Active Workflows" icon={<WorkflowIcon size={13} />} s={stats.workflows} sub={`of ${stats.workflows.total} total`} color={c.accent} />
        <Stat label="AI Requests" icon={<Sparkles size={13} />} s={stats.aiRequests} sub="last 30 days" color={c.accent} />
        <Stat label="Tasks Completed" icon={<CheckCheck size={13} />} s={stats.tasksCompleted} sub="completed in Notes & Tasks, 30d" color={c.good} />
      </section>

      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><LayoutGrid size={15} className="text-accent" />My widget board</h2>
          <Link to="/widgets" className="text-xs text-accent hover:underline">Customize widgets</Link>
        </div>
        <WidgetBoard />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title={<span className="flex items-center gap-2"><TrendingUp size={15} className="text-accent" />Activity, last 14 days</span>}
          action={<Link to="/analytics" className="text-xs text-accent hover:underline">Full analytics</Link>}>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chart} margin={{ left: -18, right: 4, top: 4 }}>
                <CartesianGrid stroke={c.line} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
                <YAxis tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip {...tip} />
                <Bar dataKey="execSuccess" name="Runs ok" stackId="a" fill={c.good} radius={[0, 0, 0, 0]} />
                <Bar dataKey="execFailed" name="Runs failed" stackId="a" fill={c.bad} radius={[3, 3, 0, 0]} />
                <Line dataKey="aiRequests" name="AI requests" stroke={c.accent} strokeWidth={2} dot={false} type="monotone" />
                <Line dataKey="tasksCompleted" name="Tasks done" stroke={c.info} strokeWidth={2} dot={false} type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-mute">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: c.good }} />Runs ok</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: c.bad }} />Runs failed</span>
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-3" style={{ background: c.accent }} />AI requests</span>
            <span className="flex items-center gap-1.5"><i className="h-0.5 w-3" style={{ background: c.info }} />Tasks done</span>
          </div>
        </Panel>

        <Panel title="Quick actions" flush>
          <ul className="divide-y divide-line/60">
            {[
              { i: <Wand2 size={16} />, l: 'Generate a workflow from a sentence', s: 'AI Action Composer', to: '/composer' },
              { i: <MessageSquare size={16} />, l: 'Ask the AI Assistant', s: 'Chat, then turn it into a workflow', to: '/assistant' },
              { i: <Smartphone size={16} />, l: 'Add a Shortcut', s: 'Launch it from here via URL scheme', to: '/shortcuts?new=1' },
              { i: <WorkflowIcon size={16} />, l: 'Open Workflow Studio', s: 'Build visually with nodes', to: '/workflows' },
              { i: <ClipboardList size={16} />, l: 'Summarize clipboard text', s: 'Clipboard AI', to: '/clipboard' },
              { i: <StickyNote size={16} />, l: 'Plan tasks for today', s: 'Notes & Tasks', to: '/notes' },
            ].map((a) => (
              <li key={a.to}><button onClick={() => nav(a.to)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-line/40"><span className="text-accent">{a.i}</span><span className="min-w-0"><span className="block truncate text-sm font-medium">{a.l}</span><span className="block truncate text-xs text-mute">{a.s}</span></span></button></li>
            ))}
          </ul>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><ActivityIcon size={15} />Recent activities</span>} action={<Link to="/activity" className="text-xs text-accent hover:underline">All logs</Link>} flush>
          {data.recentActivities.length === 0 ? <Empty title="No activity yet" /> : (
            <ul className="divide-y divide-line/60">
              {data.recentActivities.map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 break-words">{a.message}</span>
                  <span className="flex shrink-0 flex-col items-end gap-1 text-[11px] text-mute">{timeAgo(a.ts)}{a.source === 'demo' && <DemoTag />}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Star size={15} />Favorite shortcuts</span>} action={<Link to="/shortcuts" className="text-xs text-accent hover:underline">Manage</Link>} flush>
          {data.favoriteShortcuts.length === 0 ? <Empty icon={<Star />} title="No favorites">Star a shortcut in My Shortcuts to pin it here.</Empty> : (
            <ul className="divide-y divide-line/60">
              {data.favoriteShortcuts.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                  <div className="min-w-0"><div className="truncate font-medium">{s.name}</div><div className="text-xs text-mute">{s.category} · used {timeAgo(s.lastUsedAt)}</div></div>
                  {s.source === 'demo' && <DemoTag />}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><WorkflowIcon size={15} />Recent workflows</span>} action={<Link to="/workflows" className="text-xs text-accent hover:underline">Studio</Link>} flush>
          {data.recentWorkflows.length === 0 ? <Empty icon={<WorkflowIcon />} title="No workflows yet" /> : (
            <ul className="divide-y divide-line/60">
              {data.recentWorkflows.map((w) => (
                <li key={w.id}><Link to={`/workflows/${w.id}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-line/40">
                  <div className="min-w-0"><div className="truncate font-medium">{w.name}</div><div className="text-xs text-mute">{w.nodeCount} nodes · {timeAgo(w.updatedAt)}</div></div>
                  <span className="flex items-center gap-1.5">{w.source === 'demo' && <DemoTag />}<StatusBadge status={w.status} /></span>
                </Link></li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Bot size={15} />AI usage overview</span>} action={<Link to="/integrations" className="text-xs text-accent hover:underline">Providers</Link>}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><div className="text-xs text-mute">Requests, 30d</div><div className="font-mono text-2xl">{data.aiUsage.requests30d}</div></div>
            <div><div className="text-xs text-mute">Failed</div><div className="font-mono text-2xl">{data.aiUsage.failed30d}</div></div>
          </div>
          <div className="mt-3 space-y-1.5">
            {data.aiUsage.providers.length === 0 ? (
              <div className="rounded-md border border-warn/30 bg-warn/10 p-2.5 text-xs text-warn">No provider connected. AI features use the limited built-in rule engine until you add one.</div>
            ) : data.aiUsage.providers.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-sm"><span className="truncate">{p.name}{p.isDefault && <span className="ml-1.5 text-[10px] uppercase text-accent">default</span>}</span><StatusBadge status={p.status} /></div>
            ))}
          </div>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><MessageSquare size={15} />Recent AI conversations</span>} action={<Link to="/assistant" className="text-xs text-accent hover:underline">Open</Link>} flush>
          {data.recentConversations.length === 0 ? <Empty icon={<MessageSquare />} title="No conversations" /> : (
            <ul className="divide-y divide-line/60">
              {data.recentConversations.map((c) => (
                <li key={c.id}><Link to={`/assistant?c=${c.id}`} className="block px-4 py-2.5 text-sm hover:bg-line/40">
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-medium">{c.title}</span>{c.source === 'demo' && <DemoTag />}</div>
                  <div className="truncate text-xs text-mute">{c.preview}</div>
                </Link></li>
              ))}
            </ul>
          )}
        </Panel>

        <div className="lg:col-span-3 lg:grid lg:grid-cols-3 lg:gap-4">
          <div className="lg:col-span-1"><DeviceStatus /></div>
          <Panel className="mt-4 lg:col-span-2 lg:mt-0" title={<span className="flex items-center gap-2"><Wifi size={15} />What the web app can and cannot do on iOS</span>}>
            <div className="grid gap-2 text-sm sm:grid-cols-2">
              {[
                [<Globe size={14} />, 'Web Supported', 'Dashboard, notes, tasks, workflows, AI chat, demo runs, encryption (Web Crypto).', 'good'],
                [<Smartphone size={14} />, 'Apple Shortcuts Required', 'Anything on the phone itself: Wi-Fi, Low Power Mode, battery triggers, notifications.', 'info'],
                [<Download size={14} />, 'API Required', 'AI providers, Google Calendar, external APIs. Keys/OAuth and CORS may apply.', 'warn'],
                [<Lock size={14} />, 'User Permission Required', 'Notifications, clipboard, location: iOS asks every time.', 'warn'],
              ].map(([i, t, d, tone]) => (
                <div key={t as string} className="rounded-lg border border-line bg-raised/40 p-3"><div className="mb-1 flex items-center gap-2"><Badge tone={tone as string}>{i}{t}</Badge></div><div className="text-xs text-mute">{d}</div></div>
              ))}
            </div>
            <p className="mt-3 text-xs text-mute"><b className="text-bad">Unsupported:</b> reading the battery in the background, toggling Wi-Fi from a website, reading all notifications, background execution, controlling other apps, installing Shortcuts without confirmation.</p>
          </Panel>
        </div>
      </div>
    </>
  );
}

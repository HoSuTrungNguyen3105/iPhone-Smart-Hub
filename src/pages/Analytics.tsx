import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useFetch, useChartColors } from '../lib/hooks';
import type { Analytics as A } from '../lib/types';
import { DemoTag, ErrorBox, Loading, PageHeader, Panel, Segmented, Empty } from '../components/ui';
import { fmtDay } from '../lib/utils';

export default function Analytics() {
  const [range, setRange] = useState<7 | 30 | 90>(30);
  const { data, error, loading, reload } = useFetch<A>(`/analytics?range=${range}`);
  const c = useChartColors();
  const tip = { contentStyle: { background: c.panel, border: `1px solid ${c.line}`, borderRadius: 8, fontSize: 12, color: c.ink }, cursor: { fill: c.line, opacity: 0.25 } };
  const axis = { tick: { fill: c.mute, fontSize: 11 }, tickLine: false, axisLine: false } as const;
  const days = data?.days.map((d) => ({ ...d, day: fmtDay(d.date) })) ?? [];
  const total = (k: 'aiRequests' | 'execSuccess' | 'execFailed' | 'shortcutRuns' | 'tasksCompleted') => days.reduce((s, d) => s + d[k], 0);

  return (
    <>
      <PageHeader title="Analytics" crumbs={[{ label: 'Overview' }, { label: 'Analytics' }]}
        subtitle={data && <>Time zone: {data.timezone}{data.hasDemo && <span className="ml-2 inline-flex items-center gap-1.5"><DemoTag /> includes sample data ({data.demo.aiRequests} AI requests, {data.demo.executions} runs, {data.demo.shortcutRuns} shortcut launches, {data.demo.tasksCompleted} tasks)</span>}</>}
        actions={<Segmented value={range} onChange={setRange} items={[{ id: 7, label: '7 days' }, { id: 30, label: '30 days' }, { id: 90, label: '90 days' }]} />} />
      {loading && !data ? <Loading /> : error || !data ? <ErrorBox message={error || 'No data'} onRetry={reload} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="AI requests over time" action={<span className="font-mono text-sm text-mute">{total('aiRequests')} total</span>}>
            <div className="h-60"><ResponsiveContainer width="100%" height="100%"><AreaChart data={days} margin={{ left: -18, right: 6, top: 6 }}>
              <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.accent} stopOpacity={0.35} /><stop offset="100%" stopColor={c.accent} stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke={c.line} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" {...axis} minTickGap={28} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} />
              <Area dataKey="aiRequests" name="AI requests" stroke={c.accent} strokeWidth={2} fill="url(#ga)" type="monotone" />
            </AreaChart></ResponsiveContainer></div>
          </Panel>
          <Panel title="Workflow executions" action={<span className="font-mono text-sm text-mute">{total('execSuccess')} ok · {total('execFailed')} failed</span>}>
            <div className="h-60"><ResponsiveContainer width="100%" height="100%"><BarChart data={days} margin={{ left: -18, right: 6, top: 6 }}>
              <CartesianGrid stroke={c.line} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" {...axis} minTickGap={28} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} />
              <Bar dataKey="execSuccess" name="Succeeded" stackId="x" fill={c.good} /><Bar dataKey="execFailed" name="Failed" stackId="x" fill={c.bad} radius={[3, 3, 0, 0]} />
            </BarChart></ResponsiveContainer></div>
          </Panel>
          <Panel title="Shortcut usage" action={<span className="font-mono text-sm text-mute">{total('shortcutRuns')} launches</span>}>
            {data.shortcutUsage.length === 0 ? <Empty title="No shortcut launches in this range" /> : (
              <div style={{ height: Math.max(180, data.shortcutUsage.length * 34) }}><ResponsiveContainer width="100%" height="100%"><BarChart data={data.shortcutUsage} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid stroke={c.line} strokeDasharray="3 3" horizontal={false} /><XAxis type="number" {...axis} allowDecimals={false} /><YAxis type="category" dataKey="name" width={120} {...axis} />
                <Tooltip {...tip} /><Bar dataKey="count" name="Launches" fill={c.info} radius={[0, 3, 3, 0]} />
              </BarChart></ResponsiveContainer></div>
            )}
          </Panel>
          <Panel title="Tasks completed (Notes & Tasks)" action={<span className="font-mono text-sm text-mute">{total('tasksCompleted')} completed</span>}>
            <div className="h-60"><ResponsiveContainer width="100%" height="100%"><AreaChart data={days} margin={{ left: -18, right: 6, top: 6 }}>
              <defs><linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c.good} stopOpacity={0.3} /><stop offset="100%" stopColor={c.good} stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke={c.line} strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" {...axis} minTickGap={28} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} />
              <Area dataKey="tasksCompleted" name="Tasks completed" stroke={c.good} strokeWidth={2} fill="url(#gb)" type="monotone" />
            </AreaChart></ResponsiveContainer></div>
            <p className="mt-2 text-xs text-mute">Counts tasks marked done in Notes &amp; Tasks, using the completion timestamp. Workflow runs are counted separately above.</p>
          </Panel>
        </div>
      )}
    </>
  );
}

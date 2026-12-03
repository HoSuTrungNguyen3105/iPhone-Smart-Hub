import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarClock, Copy, Edit3, ExternalLink, Play, Plus, RefreshCw, SlidersHorizontal, Smartphone, Trash2, Zap } from 'lucide-react';
import { useApp } from '../context/app';
import { triggerUrl } from '../lib/api';
import { db } from '../lib/db';
import { useDbVersion } from '../lib/hooks';
import { runTrigger } from '../lib/scheduler';
import type { TriggerKind, TriggerRule, TriggerSchedule } from '../lib/types';
import { Badge, Confirm, DemoTag, Empty, Field, Modal, PageHeader, Panel, Spinner, StatusBadge, Switch, TableWrap } from '../components/ui';
import { cx, fmtDateTime, timeAgo } from '../lib/utils';

interface FormState {
  id?: string;
  name: string;
  workflowId: string;
  kind: TriggerKind;
  enabled: boolean;
  schedule: TriggerSchedule;
  event: string;
}

const blank = (workflowId = ''): FormState => ({
  name: '', workflowId, kind: 'schedule', enabled: true,
  schedule: { type: 'daily', time: '07:00', everyMinutes: 60, at: '' }, event: '',
});

const KIND_LABEL: Record<TriggerKind, string> = {
  manual: 'Manual', schedule: 'Schedule', shortcut: 'Shortcut URL', webhook: 'Webhook (server needed)', 'device-event': 'iOS device event',
};

function describe(t: TriggerRule): string {
  if (t.kind === 'schedule') {
    if (t.schedule.type === 'daily') return `Every day at ${t.schedule.time || '—'} (in-app)`;
    if (t.schedule.type === 'interval') return `Every ${t.schedule.everyMinutes || 60} minutes (in-app)`;
    if (t.schedule.type === 'once') return t.schedule.at ? `Once at ${fmtDateTime(t.schedule.at)}` : 'Once (no date set)';
  }
  if (t.kind === 'device-event') return t.event || 'iOS event not described';
  if (t.kind === 'webhook') return 'Cannot receive HTTP webhooks without a server';
  if (t.kind === 'shortcut') return 'A Shortcut opens the trigger URL';
  return 'Started manually from this dashboard';
}

export default function Triggers() {
  const { toast } = useApp();
  const [params, setParams] = useSearchParams();
  const version = useDbVersion();
  const [edit, setEdit] = useState<FormState | null>(params.get('new') ? blank() : null);
  const [del, setDel] = useState<TriggerRule | null>(null);
  const [running, setRunning] = useState('');
  const [saving, setSaving] = useState(false);

  const rules = useMemo(() => {
    void version;
    return [...db.triggers].sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.name.localeCompare(b.name));
  }, [version]);
  const workflows = useMemo(() => { void version; return [...db.workflows].sort((a, b) => a.name.localeCompare(b.name)); }, [version]);
  const workflowName = (id: string) => db.workflows.find((w) => w.id === id)?.name || 'Missing workflow';

  const openNew = () => {
    if (params.get('new')) { params.delete('new'); setParams(params, { replace: true }); }
    setEdit(blank(workflows.find((w) => w.status === 'active')?.id || workflows[0]?.id || ''));
  };

  const save = async () => {
    if (!edit) return;
    if (!edit.name.trim()) return toast('Name is required', 'err');
    if (!edit.workflowId) return toast('Choose a workflow', 'err');
    if (edit.kind === 'schedule') {
      if (edit.schedule.type === 'daily' && !/^\d{2}:\d{2}$/.test(edit.schedule.time)) return toast('Use HH:MM for the daily time', 'err');
      if (edit.schedule.type === 'interval' && (!edit.schedule.everyMinutes || edit.schedule.everyMinutes < 1)) return toast('Interval must be at least 1 minute', 'err');
      if (edit.schedule.type === 'once' && !edit.schedule.at) return toast('Choose a date and time', 'err');
    }
    setSaving(true);
    try {
      const at = new Date().toISOString();
      if (edit.id) {
        db.update('triggers', edit.id, { ...edit, updatedAt: at });
        db.log('trigger.update', `Updated trigger "${edit.name}"`, { id: edit.id });
        toast('Trigger updated');
      } else {
        const doc: TriggerRule = {
          id: db.uid(), ...edit, lastRunAt: null, lastStatus: null, lastError: '', runCount: 0,
          createdAt: at, updatedAt: at, source: 'user',
        };
        db.insert('triggers', doc);
        db.log('trigger.create', `Created trigger "${doc.name}"`, { id: doc.id });
        toast('Trigger created');
      }
      setEdit(null);
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const run = async (t: TriggerRule) => {
    setRunning(t.id);
    try {
      const ex = await runTrigger(t, 'manual (triggers page)');
      toast(ex.status === 'success' ? `Ran "${workflowName(t.workflowId)}"` : `Run failed: ${ex.error}`, ex.status === 'success' ? 'ok' : 'err');
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setRunning('');
    }
  };

  const scan = () => {
    let added = 0;
    const at = new Date().toISOString();
    for (const wf of db.workflows) {
      for (const n of wf.nodes.filter((x) => x.type === 'trigger')) {
        const kind = (n.config?.triggerKind || 'manual') as TriggerKind;
        if (kind === 'manual') continue;
        const exists = db.triggers.some((t) => t.workflowId === wf.id && t.kind === kind && (kind !== 'device-event' || t.event === (n.config?.event || '')));
        if (exists) continue;
        const m = String(n.config?.schedule || '').match(/(\d{1,2}):(\d{2})/);
        db.insert('triggers', {
          id: db.uid(),
          name: `${wf.name} · ${KIND_LABEL[kind]}`,
          workflowId: wf.id,
          kind,
          enabled: false,
          schedule: { type: 'daily', time: m ? `${m[1].padStart(2, '0')}:${m[2]}` : '07:00', everyMinutes: 60, at: '' },
          event: String(n.config?.event || ''),
          lastRunAt: null, lastStatus: null, lastError: '', runCount: 0,
          createdAt: at, updatedAt: at, source: 'user',
        });
        added++;
      }
    }
    db.log('trigger.scan', `Imported ${added} trigger(s) from workflows`);
    toast(added ? `Added ${added} rule(s) from workflow triggers` : 'No new workflow triggers found', added ? 'ok' : 'info');
  };

  const copy = (id: string) => navigator.clipboard?.writeText(triggerUrl(id)).then(() => toast('Trigger URL copied'), () => toast('Copy failed', 'err'));

  const enabled = rules.filter((r) => r.enabled).length;
  const scheduled = rules.filter((r) => r.kind === 'schedule').length;
  const device = rules.filter((r) => r.kind === 'device-event').length;

  return (
    <>
      <PageHeader title="Triggers & Rules" crumbs={[{ label: 'Automation' }, { label: 'Triggers & Rules' }]}
        subtitle="One place for schedules, URL triggers and iOS device events. In-app schedules run only while a dashboard tab is open; iOS automations can open the trigger URL or call the server webhook."
        actions={<><button className="btn" onClick={scan}><RefreshCw size={15} /> Import from workflows</button><button className="btn btn-primary" onClick={openNew}><Plus size={15} /> New rule</button></>} />

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Rules', rules.length, <SlidersHorizontal key="a" size={15} />],
          ['Enabled', enabled, <Zap key="b" size={15} />],
          ['Schedules', scheduled, <CalendarClock key="c" size={15} />],
          ['iOS events', device, <Smartphone key="d" size={15} />],
        ].map(([label, value, icon]) => (
          <div key={String(label)} className="glass rounded-xl p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-mute">{icon}{label}</div>
            <div className="mt-1 font-mono text-2xl font-semibold">{value}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 rounded-lg border border-info/30 bg-info/10 px-3.5 py-2.5 text-sm text-info">
        <b>Client-only scheduling.</b> The app checks due rules every 20 seconds while open. For unattended runs, create an iOS Personal Automation (Time of Day, Battery, Wi-Fi…) that opens the rule's trigger URL. A real webhook needs a server, which this build does not have.
      </div>

      <Panel flush>
        {rules.length === 0 ? (
          <Empty icon={<CalendarClock size={26} />} title="No trigger rules yet">
            Create a rule, or import the trigger nodes already saved in your workflows.
            <div className="mt-3"><button className="btn btn-primary" onClick={openNew}><Plus size={15} /> New rule</button></div>
          </Empty>
        ) : (
          <TableWrap>
            <thead className="border-b border-line/70"><tr><th className="th">Rule</th><th className="th">Kind</th><th className="th">Workflow</th><th className="th">When</th><th className="th">Last run</th><th className="th">On</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line/50">
              {rules.map((r) => {
                const missing = !db.workflows.some((w) => w.id === r.workflowId);
                return (
                  <tr key={r.id} className="hover:bg-line/20">
                    <td className="td"><div className="flex items-center gap-2"><span className="font-medium">{r.name}</span>{r.source === 'demo' && <DemoTag />}</div><div className="font-mono text-[11px] text-mute">{r.id.slice(0, 8)}</div></td>
                    <td className="td"><Badge tone={r.kind === 'webhook' ? 'warn' : r.kind === 'device-event' ? 'info' : 'mute'}>{KIND_LABEL[r.kind]}</Badge></td>
                    <td className={cx('td max-w-[180px] truncate', missing && 'text-bad')}>{workflowName(r.workflowId)}</td>
                    <td className="td max-w-[240px] text-xs text-mute">{describe(r)}</td>
                    <td className="td whitespace-nowrap text-xs text-mute">
                      {r.lastRunAt ? <><div>{timeAgo(r.lastRunAt)}</div><StatusBadge status={r.lastStatus || 'untested'} /></> : 'never'}
                      <div>{r.runCount} runs</div>
                    </td>
                    <td className="td"><Switch checked={r.enabled} onChange={(v) => { db.update('triggers', r.id, { enabled: v, updatedAt: new Date().toISOString() }); db.log('trigger.toggle', `${v ? 'Enabled' : 'Disabled'} trigger "${r.name}"`, { id: r.id }); }} label={`Enable ${r.name}`} /></td>
                    <td className="td">
                      <div className="flex items-center justify-end gap-1">
                        <button className="btn btn-sm" onClick={() => run(r)} disabled={running === r.id || missing}>{running === r.id ? <Spinner /> : <Play size={13} />} Run</button>
                        <button className="btn btn-sm" onClick={() => copy(r.workflowId)} title="Copy the URL trigger for this workflow"><Copy size={13} /></button>
                        <button className="btn btn-sm" onClick={() => setEdit({ id: r.id, name: r.name, workflowId: r.workflowId, kind: r.kind, enabled: r.enabled, schedule: { ...r.schedule }, event: r.event })} aria-label="Edit"><Edit3 size={13} /></button>
                        <button className="btn btn-sm btn-danger" onClick={() => setDel(r)} aria-label="Delete"><Trash2 size={13} /></button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Panel>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit trigger rule' : 'New trigger rule'} wide
        footer={<><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner />}Save rule</button></>}>
        {edit && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Field label="Rule name"><input className="field" autoFocus value={edit.name} maxLength={100} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Workflow">
                <select className="field" value={edit.workflowId} onChange={(e) => setEdit({ ...edit, workflowId: e.target.value })}>
                  <option value="">Choose a workflow…</option>
                  {workflows.map((w) => <option key={w.id} value={w.id}>{w.name}{w.status !== 'active' ? ` (${w.status})` : ''}</option>)}
                </select>
              </Field>
              <Field label="Trigger kind">
                <select className="field" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as TriggerKind })}>
                  <option value="schedule">Schedule (in-app)</option>
                  <option value="device-event">iOS Personal Automation</option>
                  <option value="shortcut">Shortcut opens the URL</option>
                  <option value="webhook">Webhook (needs a server)</option>
                  <option value="manual">Manual only</option>
                </select>
              </Field>
            </div>

            {edit.kind === 'schedule' && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Schedule type">
                  <select className="field" value={edit.schedule.type} onChange={(e) => setEdit({ ...edit, schedule: { ...edit.schedule, type: e.target.value as TriggerSchedule['type'] } })}>
                    <option value="daily">Daily at a time</option>
                    <option value="interval">Every N minutes</option>
                    <option value="once">Once at a date</option>
                  </select>
                </Field>
                {edit.schedule.type === 'daily' && <Field label="Time (HH:MM)"><input className="field" type="time" value={edit.schedule.time} onChange={(e) => setEdit({ ...edit, schedule: { ...edit.schedule, time: e.target.value } })} /></Field>}
                {edit.schedule.type === 'interval' && <Field label="Every (minutes)"><input className="field" type="number" min={1} max={10080} value={edit.schedule.everyMinutes} onChange={(e) => setEdit({ ...edit, schedule: { ...edit.schedule, everyMinutes: Number(e.target.value) } })} /></Field>}
                {edit.schedule.type === 'once' && <Field label="Date & time"><input className="field" type="datetime-local" value={edit.schedule.at ? edit.schedule.at.slice(0, 16) : ''} onChange={(e) => setEdit({ ...edit, schedule: { ...edit.schedule, at: e.target.value ? new Date(e.target.value).toISOString() : '' } })} /></Field>}
              </div>
            )}
            {edit.kind === 'device-event' && (
              <Field label="iOS event" hint="Describe what you will configure in Shortcuts > Automation, e.g. Battery level falls below 20%.">
                <input className="field" value={edit.event} onChange={(e) => setEdit({ ...edit, event: e.target.value })} placeholder="Battery level falls below 20%" />
              </Field>
            )}
            {(edit.kind === 'device-event' || edit.kind === 'shortcut' || edit.kind === 'webhook') && (
              <div className="rounded-md border border-line bg-raised/40 p-3 text-xs text-mute">
                <div className="mb-1 font-medium text-ink">Trigger URL for the Shortcut</div>
                <div className="flex gap-2">
                  <input readOnly className="field font-mono text-[11px]" value={triggerUrl(edit.workflowId || '<WORKFLOW_ID>')} onFocus={(e) => e.target.select()} />
                  <button type="button" className="btn btn-sm" onClick={() => copy(edit.workflowId || '')} disabled={!edit.workflowId}><Copy size={13} /></button>
                </div>
                <p className="mt-1.5">In Shortcuts, add the action <b>Open URLs</b> and paste this. The app must open to run the workflow.</p>
              </div>
            )}
            {edit.kind === 'webhook' && <div className="rounded-md border border-warn/30 bg-warn/10 p-2.5 text-xs text-warn">A client-only build cannot receive HTTP webhooks. Use the URL trigger above, or host a small proxy if you need real webhooks.</div>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.enabled} onChange={(e) => setEdit({ ...edit, enabled: e.target.checked })} /> Enabled</label>
          </form>
        )}
      </Modal>

      <Confirm open={!!del} title="Delete trigger rule?" message={<>“{del?.name}” will be removed. The workflow itself is not touched.</>} onCancel={() => setDel(null)}
        onConfirm={() => { if (del) { db.remove('triggers', del.id); db.log('trigger.delete', `Deleted trigger "${del.name}"`); toast('Rule deleted'); setDel(null); } }} />

      <div className="mt-4 flex items-center justify-between gap-2 text-xs text-mute">
        <span>Scheduler time zone: <b className="text-ink">{db.settings.timezone}</b></span>
        <a className="inline-flex items-center gap-1 text-accent hover:underline" href="/api-config"><ExternalLink size={12} /> Trigger URL & token</a>
      </div>
    </>
  );
}

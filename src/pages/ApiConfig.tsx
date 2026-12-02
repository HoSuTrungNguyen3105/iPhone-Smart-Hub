import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CheckCircle2, CloudOff, Copy, Database, Download, Eye, EyeOff, ExternalLink, Globe, HardDrive,
  KeyRound, Link2, Lock, Plug, RefreshCw, Server, ShieldCheck, Trash2, Upload,
} from 'lucide-react';
import { useApp } from '../context/app';
import { api, triggerUrl } from '../lib/api';
import { providerViews } from '../lib/ai/client';
import { db } from '../lib/db';
import { useDbVersion } from '../lib/hooks';
import { Badge, Confirm, Field, PageHeader, Panel } from '../components/ui';
import { cx, download, timeAgo } from '../lib/utils';

function bytesLabel(n: number | null | undefined) {
  if (n === null || n === undefined) return 'unknown';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export default function ApiConfig() {
  const { toast, settings, saveSettings } = useApp();
  const version = useDbVersion();
  const workflows = useMemo(() => { void version; return [...db.workflows].sort((a, b) => a.name.localeCompare(b.name)); }, [version]);
  const providers = useMemo(() => { void version; return providerViews(); }, [version]);
  const [wfId, setWfId] = useState(workflows[0]?.id || '');
  const [reveal, setReveal] = useState(false);
  const [regen, setRegen] = useState(false);
  const [reset, setReset] = useState(false);
  const [storage, setStorage] = useState<{ bytes: number; quota: number | null; usage: number | null }>({ bytes: 0, quota: null, usage: null });
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    db.storageEstimate().then(setStorage).catch(() => undefined);
  }, [version]);

  const token = db.meta.runToken;
  const url = triggerUrl(wfId || '<WORKFLOW_ID>');
  const copy = (value: string, label = 'Copied') => navigator.clipboard?.writeText(value).then(() => toast(label), () => toast('Copy failed', 'err'));
  const pct = storage.quota ? Math.min(100, Math.round(((storage.usage || storage.bytes) / storage.quota) * 100)) : null;

  const regenerate = async () => {
    try {
      const r = await api.post<{ token: string }>('/settings/hook/regenerate');
      setRegen(false);
      setReveal(true);
      toast('Trigger token regenerated. Old Shortcut URLs no longer work.');
      void r;
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const doExport = () => {
    const data = db.exportAll();
    download(`ish-backup-${new Date().toISOString().slice(0, 10)}.json`, data);
    db.log('data.export', 'Exported a local backup');
    toast('Backup downloaded. API keys live in .env and are not included.');
  };

  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const r = db.importAll(json);
      const total = Object.values(r.imported).reduce((a, b) => a + b, 0);
      toast(`Imported ${total} record(s). Existing records with the same id were updated.`);
    } catch (e: any) {
      toast(`Import failed: ${e.message}`, 'err');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const endpoints = [
    ['GET', '/dashboard', 'Stats, recent activity, charts'],
    ['GET', '/analytics?range=7|30|90', 'Daily usage, runs, tasks completed'],
    ['GET/POST', '/shortcuts', 'Shortcut CRUD'],
    ['GET/POST', '/workflows', 'Workflow CRUD'],
    ['POST', '/workflows/:id/run', 'Demo or live-AI run'],
    ['POST', '/ai/generate-workflow', 'AI or offline planner'],
    ['POST', '/ai/complete', 'Direct provider call'],
    ['POST', '/assistant/chat', 'AI chat with saved history'],
    ['GET/PUT', '/providers', 'Provider configuration'],
    ['GET', '/data/export', 'Local backup'],
  ];

  return (
    <>
      <PageHeader title="API Configuration" crumbs={[{ label: 'System' }, { label: 'API Configuration' }]}
        subtitle="This build has no server. “API” here means the internal local handlers plus the AI providers your browser calls directly."
        actions={<><Badge tone="good"><ShieldCheck size={11} /> client-only</Badge><Badge tone="info"><CloudOff size={11} /> no server storage</Badge></>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ['Mode', 'client-only', <Globe key="m" size={15} />, 'good'],
          ['Data storage', 'localStorage in this browser', <HardDrive key="s" size={15} />, 'good'],
          ['Network calls', 'AI providers only', <Plug key="p" size={15} />, 'info'],
        ].map(([label, value, icon, tone]) => (
          <div key={String(label)} className="glass rounded-xl p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-mute">{icon}{label}</div>
            <div className={cx('mt-1 text-sm font-medium', tone === 'good' && 'text-good', tone === 'info' && 'text-info')}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={<span className="flex items-center gap-2"><Link2 size={15} />Trigger URL & token</span>} action={<Badge tone="warn">URL trigger, not a webhook</Badge>}>
          <Field label="Workflow">
            <select className="field" value={wfId} onChange={(e) => setWfId(e.target.value)}>
              {workflows.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              {workflows.length === 0 && <option value="">No workflows yet</option>}
            </select>
          </Field>
          <div className="mt-2 flex gap-2">
            <input className="field font-mono text-[11px]" readOnly value={url} onFocus={(e) => e.target.select()} />
            <button className="btn btn-sm" onClick={() => copy(url, 'Trigger URL copied')}><Copy size={13} /></button>
            <a className="btn btn-sm" href={url} target="_blank" rel="noreferrer" title="Open the trigger URL"><ExternalLink size={13} /></a>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="label">Token</div>
              <code className="block truncate rounded-md border border-line bg-raised/40 px-2 py-1.5 font-mono text-xs">{reveal ? token : '•'.repeat(Math.min(32, token.length))}</code>
            </div>
            <button className="btn btn-sm" onClick={() => setReveal((v) => !v)} title={reveal ? 'Hide token' : 'Reveal token'}>{reveal ? <EyeOff size={13} /> : <Eye size={13} />}</button>
            <button className="btn btn-sm" onClick={() => copy(token, 'Token copied')}><Copy size={13} /></button>
            <button className="btn btn-sm btn-danger" onClick={() => setRegen(true)}><RefreshCw size={13} /> Regenerate</button>
          </div>
          <p className="mt-2 text-xs text-mute">The token is checked by the app when it opens with <code>?run=…&token=…</code>. It is removed from the address bar after the run starts.</p>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Server size={15} />Webhooks</span>} action={<Badge tone="bad">not available</Badge>}>
          <div className="rounded-lg border border-warn/30 bg-warn/10 p-3 text-sm text-warn">
            <div className="flex items-center gap-1.5 font-medium"><AlertTriangle size={14} /> A client-only app cannot receive HTTP webhooks.</div>
            <p className="mt-1 text-xs">There is no public endpoint and no server process. Anyone who tells you otherwise is describing a different deployment.</p>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-good" /><span><b className="text-ink">Use the URL trigger instead.</b> A Shortcut or Personal Automation opens the URL, and the app runs the workflow in the browser.</span></div>
            <div className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-good" /><span><b className="text-ink">Use an AI provider directly.</b> Keys come from the project .env file and are sent only to the provider you choose.</span></div>
            <div className="flex items-start gap-2"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" /><span><b className="text-ink">Need real webhooks?</b> You would need a separate backend or automation service (n8n, a serverless function) outside this app. That is intentionally out of scope here.</span></div>
          </div>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><KeyRound size={15} />AI providers</span>} action={<Link to="/integrations" className="text-xs text-accent hover:underline">Configure</Link>}>
          <div className="mb-3">
            <Field label="Default provider" hint="Used when a page does not choose a provider.">
              <select className="field" value={settings?.defaultProvider || ''} onChange={(e) => saveSettings({ defaultProvider: e.target.value })}>
                <option value="">None (automatic: first usable provider)</option>
                {providers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.hasKey ? '' : ' — no key'}</option>)}
              </select>
            </Field>
          </div>
          <ul className="divide-y divide-line/50">
            {providers.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate font-medium">{p.name}{p.isDefault && <Badge tone="accent">default</Badge>}</div>
                  <div className="truncate text-[11px] text-mute">{p.hasKey ? 'key via .env' : 'no key in .env'} · {p.model || 'no model'} · tested {timeAgo(p.lastTestedAt)}</div>
                </div>
                <Badge tone={p.status === 'connected' ? 'good' : p.status === 'error' ? 'bad' : 'mute'}>{p.status}</Badge>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-mute">Keys are read from the project .env file (VITE_…_API_KEY, see .env.example) when the app starts/builds; they are not stored in this browser and are never exported. Some providers block browser (CORS) calls; use the Custom API entry with your own proxy if needed.</p>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Database size={15} />Backup & storage</span>} action={<Badge tone="info">{bytesLabel(storage.bytes)}</Badge>}>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" onClick={doExport}><Download size={14} /> Export all data</button>
            <button className="btn" onClick={() => fileRef.current?.click()}><Upload size={14} /> Import backup</button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); }} />
            <button className="btn btn-danger" onClick={() => setReset(true)}><Trash2 size={14} /> Reset everything</button>
          </div>
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs text-mute"><span>Browser storage</span><span>{bytesLabel(storage.bytes)}{storage.quota ? ` of ~${bytesLabel(storage.quota)} quota` : ''}</span></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-line/60"><div className={cx('h-full rounded-full', (pct || 0) > 80 ? 'bg-bad' : 'bg-accent')} style={{ width: `${Math.max(2, pct ?? 2)}%` }} /></div>
            {pct !== null && <p className="mt-1 text-[11px] text-mute">Estimated total origin usage: {bytesLabel(storage.usage)} ({pct}% of quota). localStorage is typically limited to ~5 MB.</p>}
          </div>
          <ul className="mt-3 space-y-1 text-xs text-mute">
            <li>• Export contains notes, tasks, workflows, history, clipboard and encrypted vault records.</li>
            <li>• API keys and the passcode hash are deliberately excluded.</li>
            <li>• Import merges by id; it does not delete existing records.</li>
          </ul>
        </Panel>

        <Panel className="xl:col-span-2" title={<span className="flex items-center gap-2"><Lock size={15} />Internal local API surface</span>} action={<Badge tone="mute">not HTTP</Badge>}>
          <p className="text-sm text-mute">The UI calls the same REST-shaped paths it used in Phase 1, but every handler below runs in this tab and reads/writes localStorage. No request is made to this origin.</p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr><th className="th">Method</th><th className="th">Path</th><th className="th">Purpose</th></tr></thead>
              <tbody className="divide-y divide-line/50">
                {endpoints.map(([m, p, d]) => (
                  <tr key={p}><td className="td font-mono text-[11px] text-accent">{m}</td><td className="td font-mono text-[11px]">{p}</td><td className="td text-mute">{d}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="mt-3 rounded-lg border border-line bg-raised/40 p-3 text-xs text-mute">
            <summary className="cursor-pointer font-medium text-ink">Why keep the REST shape?</summary>
            <p className="mt-1">It kept the Phase 1 pages stable while removing the server. The functions are local and synchronous-ish; there is no Express app, no cookies and no database process.</p>
          </details>
        </Panel>
      </div>

      <Confirm open={regen} title="Regenerate trigger token?" message="Every existing Shortcut URL using the old token will stop working. You will need to update them." confirmLabel="Regenerate" onCancel={() => setRegen(false)} onConfirm={regenerate} />
      <Confirm open={reset} title="Reset everything?" message="This removes the local workspace, profile, passcode, notes, tasks, vault records and all settings from this browser. There is no server backup. Export a backup first if you need one." confirmLabel="Reset all data" onCancel={() => setReset(false)} onConfirm={() => { db.resetAll(); toast('Local workspace reset. Reloading…'); setTimeout(() => location.reload(), 700); }} />

      <div className="mt-4 flex items-center justify-between gap-2 text-xs text-mute">
        <span>App URL: <b className="text-ink">{location.origin}{location.pathname}</b></span>
        <Link to="/settings?tab=data" className="text-accent hover:underline">More data options in Settings</Link>
      </div>
    </>
  );
}

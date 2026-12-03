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
  const { toast, settings, saveSettings, user } = useApp();
  const isAdmin = user?.role === 'admin';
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
      db.patchMeta({ runToken: r.token });
      setRegen(false);
      setReveal(true);
      toast('Trigger token regenerated. Old Shortcut URLs no longer work.');
    } catch (e: any) {
      toast(e.message, 'err');
    }
  };

  const doExport = async () => {
    try {
      const data = await api.get('/data/export');
      download(`ish-backup-${new Date().toISOString().slice(0, 10)}.json`, data);
      toast('Backup downloaded from the server. API keys are not included.');
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const r = await db.importAll(json);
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
    ['GET', '/data/export', 'Server backup (MongoDB)'],
    ['POST', '/data/import', 'Restore a backup'],
    ['GET', '/bootstrap', 'Full data snapshot for the client cache'],
    ['POST', '/auth/register', 'Đăng kí tài khoản (tự chọn role) + tự đăng nhập'],
    ['GET/PATCH/DELETE', '/users', 'Quản lý user — Admin only'],
    ['GET/POST/PUT/DELETE', '/collections/:name', 'Notes, tasks, triggers, clipboard, vault, widgets'],
  ];

  return (
    <>
      <PageHeader title="API Configuration" crumbs={[{ label: 'System' }, { label: 'API Configuration' }]}
        subtitle="The UI talks to the Express API on this server. Every response uses the standard envelope {status, code, msg, data}."
        actions={<><Badge tone="good"><ShieldCheck size={11} /> server API</Badge><Badge tone="info"><Database size={11} /> MongoDB storage</Badge></>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ['Mode', 'server + MongoDB', <Globe key="m" size={15} />, 'good'],
          ['Data storage', 'MongoDB (server-side)', <HardDrive key="s" size={15} />, 'good'],
          ['Network calls', 'This server’s /api only', <Plug key="p" size={15} />, 'info'],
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
            <button className="btn btn-sm btn-danger" disabled={!isAdmin} title={isAdmin ? undefined : 'Chỉ dành cho Admin'} onClick={() => setRegen(true)}><RefreshCw size={13} /> Regenerate</button>
          </div>
          <p className="mt-2 text-xs text-mute">The token is checked by the app when it opens with <code>?run=…&token=…</code>. It is removed from the address bar after the run starts.</p>
        </Panel>

        <Panel title={<span className="flex items-center gap-2"><Server size={15} />Webhooks</span>} action={<Badge tone="good">available</Badge>}>
          <div className="rounded-lg border border-good/30 bg-good/10 p-3 text-sm text-good">
            <div className="flex items-center gap-1.5 font-medium"><CheckCircle2 size={14} /> The server receives webhooks at <code className="kbd">POST /api/hooks/:workflowId</code>.</div>
            <p className="mt-1 text-xs">Send the hook token in the <code className="kbd">x-hook-token</code> header (same token as the trigger URL). The workflow must be active.</p>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-good" /><span><b className="text-ink">URL trigger vẫn dùng được.</b> A Shortcut or Personal Automation opens the URL, and the app runs the workflow in the browser.</span></div>
            <div className="flex items-start gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-good" /><span><b className="text-ink">AI providers chạy ở server.</b> Keys live in the server .env / encrypted provider storage and are never sent to the browser.</span></div>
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
            <button className="btn" disabled={!isAdmin} title={isAdmin ? undefined : 'Chỉ dành cho Admin'} onClick={() => fileRef.current?.click()}><Upload size={14} /> Import backup</button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onImport(f); }} />
            <button className="btn btn-danger" disabled={!isAdmin} title={isAdmin ? undefined : 'Chỉ dành cho Admin'} onClick={() => setReset(true)}><Trash2 size={14} /> Reset everything</button>
          </div>
          {!isAdmin && <p className="mt-2 text-xs text-warn">Chỉ dành cho Admin — Import backup, Reset everything và tạo lại trigger token đã bị khoá với tài khoản Người dùng.</p>}
          <div className="mt-3">
            <div className="flex items-center justify-between text-xs text-mute"><span>Browser storage</span><span>{bytesLabel(storage.bytes)}{storage.quota ? ` of ~${bytesLabel(storage.quota)} quota` : ''}</span></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-line/60"><div className={cx('h-full rounded-full', (pct || 0) > 80 ? 'bg-bad' : 'bg-accent')} style={{ width: `${Math.max(2, pct ?? 2)}%` }} /></div>
            {pct !== null && <p className="mt-1 text-[11px] text-mute">Estimated total origin usage: {bytesLabel(storage.usage)} ({pct}% of quota). Business data itself lives in MongoDB on the server, not in this browser.</p>}
          </div>
          <ul className="mt-3 space-y-1 text-xs text-mute">
            <li>• Export contains notes, tasks, workflows, history, clipboard and encrypted vault records.</li>
            <li>• API keys and the passcode hash are deliberately excluded.</li>
            <li>• Import merges by id; it does not delete existing records.</li>
          </ul>
        </Panel>

        <Panel className="xl:col-span-2" title={<span className="flex items-center gap-2"><Lock size={15} />Server API surface</span>} action={<Badge tone="info">HTTP · envelope</Badge>}>
          <p className="text-sm text-mute">The UI calls these REST paths on the server. Every response is wrapped as <code className="kbd">{'{ status, code, msg, data }'}</code>; the client unwraps <code className="kbd">data</code> automatically.</p>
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
            <summary className="cursor-pointer font-medium text-ink">Where is the data stored?</summary>
            <p className="mt-1">On the server, in MongoDB — grouped into a few collections (<code className="kbd">meta</code>, <code className="kbd">shortcuts</code>, <code className="kbd">workflows</code>, <code className="kbd">library</code>). The browser only keeps an in-memory cache while the app is open.</p>
          </details>
        </Panel>
      </div>

      <Confirm open={regen} title="Regenerate trigger token?" message="Every existing Shortcut URL using the old token will stop working. You will need to update them." confirmLabel="Regenerate" onCancel={() => setRegen(false)} onConfirm={regenerate} />
      <Confirm open={reset} title="Reset everything?" message="This clears all data on the server (notes, tasks, vault records, settings…) and re-seeds a fresh workspace. Export a backup first if you need one." confirmLabel="Reset all data" onCancel={() => setReset(false)} onConfirm={async () => { await db.resetAll(); toast('Workspace reset. Reloading…'); setTimeout(() => location.reload(), 700); }} />

      <div className="mt-4 flex items-center justify-between gap-2 text-xs text-mute">
        <span>App URL: <b className="text-ink">{location.origin}{location.pathname}</b></span>
        <Link to="/settings?tab=data" className="text-accent hover:underline">More data options in Settings</Link>
      </div>
    </>
  );
}

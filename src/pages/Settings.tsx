import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Download, HardDrive, KeyRound, Lock, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { useApp } from '../context/app';
import { createProfile, db, hasPasscode } from '../lib/db';
import { Confirm, Field, PageHeader, Panel, Segmented, Switch, Tabs } from '../components/ui';
import { download } from '../lib/utils';

type Tab = 'general' | 'appearance' | 'automation' | 'security' | 'data';
type ClearTarget = 'history' | 'demo' | 'activities' | 'conversations' | 'clipboard' | 'notes' | 'tasks' | 'vault';
const TZ = (Intl as any).supportedValuesOf ? ((Intl as any).supportedValuesOf('timeZone') as string[]) : ['UTC'];

const CLEAR_INFO: Record<ClearTarget, { title: string; description: string }> = {
  demo: { title: 'Remove demo data', description: 'Deletes only the sample items tagged DEMO.' },
  history: { title: 'Clear automation history', description: 'Deletes all execution records.' },
  activities: { title: 'Clear activity logs', description: 'Deletes the local activity log.' },
  conversations: { title: 'Clear AI conversations', description: 'Deletes all saved chats.' },
  clipboard: { title: 'Clear clipboard history', description: 'Deletes saved Clipboard AI inputs and results.' },
  notes: { title: 'Delete all notes', description: 'Deletes every note, including pinned notes.' },
  tasks: { title: 'Delete all tasks', description: 'Deletes every task and its completion history.' },
  vault: { title: 'Delete the Secret Vault', description: 'Deletes all encrypted vault records and the vault check. Passphrase cannot recover them.' },
};

function bytesLabel(n: number | null | undefined) {
  if (n === null || n === undefined) return 'unknown';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export default function Settings() {
  const { settings, saveSettings, toast, meta, refreshMeta, logout } = useApp();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'general');
  const hook = useFetch<{ token: string; urlTemplate: string; mode: string }>('/settings/hook');
  const [name, setName] = useState(settings?.displayName ?? '');
  const [confirm, setConfirm] = useState<ClearTarget | 'reset' | null>(null);
  const [storage, setStorage] = useState<{ bytes: number; quota: number | null; usage: number | null }>({ bytes: 0, quota: null, usage: null });
  const [newPass, setNewPass] = useState('');
  const [newPass2, setNewPass2] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => setName(settings?.displayName ?? ''), [settings?.displayName]);
  useEffect(() => {
    db.storageEstimate().then(setStorage).catch(() => undefined);
  }, [meta, confirm]);

  if (!settings) return null;
  const patch = async (p: Parameters<typeof saveSettings>[0]) => { try { await saveSettings(p); toast('Saved'); } catch (e: any) { toast(e.message, 'err'); } };
  const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => toast('Copied'), () => toast('Copy failed', 'err'));

  const clear = async () => {
    if (!confirm || confirm === 'reset') return;
    const r = await api.post<{ removed: Record<string, number> }>('/data/clear', { target: confirm });
    toast(`Removed ${Object.values(r.removed).reduce((a, b) => a + b, 0)} item(s)`);
    setConfirm(null);
    refreshMeta();
  };

  const exportAll = async () => { try { download(`ish-backup-${new Date().toISOString().slice(0, 10)}.json`, await api.get('/data/export')); toast('Backup downloaded. API keys live in .env and are excluded.'); } catch (e: any) { toast(e.message, 'err'); } };

  const importBackup = async (file: File) => {
    try {
      const json = JSON.parse(await file.text());
      const r = await api.post<{ imported: Record<string, number> }>('/data/import', json);
      toast(`Imported ${Object.values(r.imported).reduce((a, b) => a + b, 0)} record(s)`);
      refreshMeta();
    } catch (e: any) {
      toast(`Import failed: ${e.message}`, 'err');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const savePasscode = async () => {
    if (newPass && newPass.length < 4) return toast('Use at least 4 characters, or leave empty to remove the passcode.', 'err');
    if (newPass !== newPass2) return toast('The passcodes do not match', 'err');
    setSavingPass(true);
    try {
      await createProfile(db.profile?.email || 'local@iphone-smart-hub', newPass);
      db.log('auth.passcode', newPass ? 'Updated the local workspace passcode' : 'Removed the local workspace passcode');
      setNewPass('');
      setNewPass2('');
      toast(newPass ? 'Passcode set' : 'Passcode removed');
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setSavingPass(false);
    }
  };

  const notifications = async (v: boolean) => {
    if (v && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      const p = await Notification.requestPermission();
      if (p !== 'granted') return toast('Notification permission was not granted', 'info');
    }
    await patch({ browserNotifications: v });
  };

  const resetAll = async () => {
    await api.post('/data/reset');
    toast('Workspace reset. Reloading…');
    setTimeout(() => location.reload(), 700);
  };

  return (
    <>
      <PageHeader title="Settings" crumbs={[{ label: 'System' }, { label: 'Settings' }]} subtitle="Client-only workspace. Changes are saved in this browser immediately." />
      <Tabs<Tab> value={tab} onChange={(t) => { setTab(t); setParams({ tab: t }, { replace: true }); }} items={[
        { id: 'general', label: 'General' }, { id: 'appearance', label: 'Appearance' }, { id: 'automation', label: 'Automation' }, { id: 'security', label: 'Security' }, { id: 'data', label: 'Data management' }]} />
      <div className="mt-4 max-w-3xl space-y-4">
        {tab === 'general' && (
          <>
            <Panel title="General">
              <div className="space-y-4">
                <Field label="Display name"><div className="flex gap-2"><input className="field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /><button className="btn" disabled={!name.trim() || name === settings.displayName} onClick={() => patch({ displayName: name.trim() })}>Save</button></div></Field>
                <Field label="Time zone" hint="Used for dates, analytics day boundaries and in-app schedules.">
                  <select className="field" value={settings.timezone} onChange={(e) => patch({ timezone: e.target.value })}>{[...new Set([settings.timezone, ...TZ])].map((z) => <option key={z}>{z}</option>)}</select>
                </Field>
                <Field label="Language" hint="The interface is English. The AI replies in the language you write. Full i18n is not included in this build."><select className="field" disabled><option>English</option></select></Field>
              </div>
            </Panel>
            <Panel title="Workspace">
              <ul className="space-y-2 text-sm">
                <li className="flex justify-between gap-3"><span className="text-mute">Storage</span><span className="text-good">Browser localStorage</span></li>
                <li className="flex justify-between gap-3"><span className="text-mute">Mode</span><span>{meta?.mode || 'client-only'}</span></li>
                <li className="flex justify-between gap-3"><span className="text-mute">Local account</span><span className="truncate">{db.profile?.email || 'local@iphone-smart-hub'}</span></li>
                <li className="flex justify-between gap-3"><span className="text-mute">Passcode</span><span>{hasPasscode() ? 'set' : 'not set'}</span></li>
                <li className="flex justify-between gap-3"><span className="text-mute">Storage used</span><span>{bytesLabel(storage.bytes)}</span></li>
              </ul>
              <p className="mt-3 text-xs text-mute">No server is involved. Clearing this site's data removes the workspace; export a backup first.</p>
            </Panel>
          </>
        )}

        {tab === 'appearance' && (
          <Panel title="Appearance">
            <Field label="Theme"><Segmented value={settings.theme} onChange={(v) => patch({ theme: v })} items={[{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }, { id: 'system', label: 'System' }]} /></Field>
          </Panel>
        )}

        {tab === 'automation' && (
          <Panel title="Automation">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4"><div><div className="text-sm font-medium">Use live AI in test runs</div><div className="text-xs text-mute">AI nodes call your default provider (uses your API quota). Everything else stays simulated.</div></div><Switch checked={settings.liveAIInDemo} onChange={(v) => patch({ liveAIInDemo: v })} label="Live AI in test runs" /></div>
              <div className="flex items-start justify-between gap-4 border-t border-line/60 pt-4"><div><div className="text-sm font-medium">Execute HTTP nodes live</div><div className="text-xs text-mute">When off, HTTP nodes are simulated. When on, the browser performs a real fetch; CORS may block the endpoint.</div></div><Switch checked={settings.liveHttpInRuns} onChange={(v) => patch({ liveHttpInRuns: v })} label="Live HTTP in runs" /></div>
              <div className="flex items-start justify-between gap-4 border-t border-line/60 pt-4"><div><div className="text-sm font-medium">Browser notifications</div><div className="text-xs text-mute">Show a notification after a scheduled or URL-triggered run. Requires permission and the tab to be open.</div></div><Switch checked={settings.browserNotifications} onChange={notifications} label="Browser notifications" /></div>
              <div className="rounded-lg border border-info/30 bg-info/10 p-3 text-xs text-info">
                <b>In-app scheduler.</b> Schedule rules are checked every 20 seconds while a dashboard tab is open. There is no background worker. For unattended runs, create an iOS Personal Automation that opens the trigger URL.
              </div>
            </div>
          </Panel>
        )}

        {tab === 'security' && (
          <>
            <Panel title={<span className="flex items-center gap-2"><KeyRound size={15} />Trigger URL token</span>}>
              <p className="mb-3 text-sm text-mute">Shortcuts open <code className="kbd">{hook.data?.urlTemplate || '…?run={workflowId}&token=…'}</code>. The app checks the token, then runs the workflow locally. There is no incoming webhook.</p>
              <div className="flex gap-2"><input readOnly className="field font-mono text-xs" value={hook.data?.token ?? ''} onFocus={(e) => e.target.select()} /><button className="btn" onClick={() => hook.data && copy(hook.data.token)} aria-label="Copy"><Copy size={15} /></button></div>
              <button className="btn btn-danger btn-sm mt-3" onClick={async () => { await api.post('/settings/hook/regenerate'); hook.reload(); toast('Token regenerated; update your Shortcuts'); }}><RefreshCw size={13} /> Regenerate</button>
              <p className="mt-4 text-xs text-mute">Treat the token like a password. It is stored in this browser and is not exported with backups.</p>
            </Panel>

            <Panel title={<span className="flex items-center gap-2"><Lock size={15} />Local passcode</span>}>
              <p className="mb-3 text-sm text-mute">{hasPasscode() ? 'A passcode is set. You are asked for it in a new browser session.' : 'No passcode is set. Anyone using this browser profile can open the workspace.'} A passcode is a local lock, not encryption of the database.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={hasPasscode() ? 'New passcode' : 'Set a passcode'} hint="Leave empty to remove the passcode."><input className="field" type="password" autoComplete="new-password" value={newPass} onChange={(e) => setNewPass(e.target.value)} /></Field>
                <Field label="Confirm passcode"><input className="field" type="password" autoComplete="new-password" value={newPass2} onChange={(e) => setNewPass2(e.target.value)} /></Field>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button className="btn btn-primary" onClick={savePasscode} disabled={savingPass}>{savingPass ? 'Saving…' : hasPasscode() ? 'Update passcode' : 'Set passcode'}</button>
                <button className="btn" onClick={() => logout()}><Lock size={14} /> Lock workspace</button>
              </div>
              <p className="mt-3 text-xs text-mute">There is no passcode reset. If you forget it, the only option is to clear site data, which deletes the workspace.</p>
            </Panel>

            <Panel title={<span className="flex items-center gap-2"><ShieldCheck size={15} />Secret Vault</span>}>
              <p className="text-sm text-mute">Vault records use AES-256-GCM with a separate passphrase (PBKDF2-SHA-256, 210k iterations). The passphrase is never stored. The vault auto-locks after 5 minutes of inactivity.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a className="btn btn-sm" href="/vault">Open Secret Vault</a>
                <button className="btn btn-sm btn-danger" onClick={() => setConfirm('vault')}><Trash2 size={13} /> Delete vault</button>
              </div>
              <p className="mt-3 text-xs text-mute">AI provider keys are read from the project .env file (VITE_…_API_KEY) and are sent only to the provider you configure. They are not stored in this browser and are never included in exports.</p>
            </Panel>
          </>
        )}

        {tab === 'data' && (
          <Panel title="Data management">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-sm font-medium">Export all data</div><div className="text-xs text-mute">JSON backup. API keys and the passcode hash are excluded.</div></div><button className="btn" onClick={exportAll}><Download size={15} /> Export</button></div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3"><div><div className="text-sm font-medium">Import a backup</div><div className="text-xs text-mute">Merges records by id; existing records with the same id are updated.</div></div><button className="btn" onClick={() => fileRef.current?.click()}><Upload size={15} /> Import</button><input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importBackup(f); }} /></div>
              <div className="border-t border-line/60 pt-3">
                <div className="flex items-center gap-2 text-sm"><HardDrive size={14} /> Storage used: <b>{bytesLabel(storage.bytes)}</b>{storage.quota ? <span className="text-xs text-mute">of ~{bytesLabel(storage.quota)} quota</span> : null}</div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-line/60"><div className="h-full rounded-full bg-accent" style={{ width: `${storage.quota ? Math.max(2, Math.min(100, Math.round(((storage.usage || storage.bytes) / storage.quota) * 100))) : 2}%` }} /></div>
              </div>
              {(Object.keys(CLEAR_INFO) as ClearTarget[]).map((k) => (
                <div key={k} className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                  <div><div className="text-sm font-medium">{CLEAR_INFO[k].title}</div><div className="text-xs text-mute">{CLEAR_INFO[k].description}{k === 'demo' && !meta?.hasDemo && ' (none present)'}</div></div>
                  <button className="btn btn-danger" onClick={() => setConfirm(k)}><Trash2 size={15} /> Clear</button>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                <div><div className="text-sm font-medium text-bad">Reset everything</div><div className="text-xs text-mute">Removes the profile, settings, all records and the passcode from this browser.</div></div>
                <button className="btn btn-danger" onClick={() => setConfirm('reset')}><Trash2 size={15} /> Reset all</button>
              </div>
            </div>
          </Panel>
        )}
      </div>

      <Confirm open={!!confirm} title={confirm === 'reset' ? 'Reset the entire workspace?' : confirm ? CLEAR_INFO[confirm].title : 'Are you sure?'}
        message={confirm === 'reset' ? 'This deletes everything in this browser, including the local profile and passcode. There is no server backup. Export a backup first if you need one.' : 'This cannot be undone.'}
        confirmLabel={confirm === 'reset' ? 'Reset all data' : 'Clear'}
        onCancel={() => setConfirm(null)}
        onConfirm={confirm === 'reset' ? resetAll : clear} />
    </>
  );
}

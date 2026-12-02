import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Download, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { useApp } from '../context/app';
import { Confirm, Field, PageHeader, Panel, Segmented, Switch, Tabs } from '../components/ui';
import { download } from '../lib/utils';

type Tab = 'general' | 'appearance' | 'automation' | 'security' | 'data';
const TZ = (Intl as any).supportedValuesOf ? ((Intl as any).supportedValuesOf('timeZone') as string[]) : ['UTC'];

export default function Settings() {
  const { settings, saveSettings, toast, meta, refreshMeta } = useApp();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'general');
  const hook = useFetch<{ token: string; urlTemplate: string }>('/settings/hook');
  const [name, setName] = useState(settings?.displayName ?? '');
  const [confirm, setConfirm] = useState<null | 'history' | 'demo' | 'activities' | 'conversations'>(null);
  useEffect(() => setName(settings?.displayName ?? ''), [settings?.displayName]);
  if (!settings) return null;
  const patch = async (p: Parameters<typeof saveSettings>[0]) => { try { await saveSettings(p); toast('Saved'); } catch (e: any) { toast(e.message, 'err'); } };
  const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => toast('Copied'), () => toast('Copy failed', 'err'));
  const clear = async () => {
    if (!confirm) return;
    const r = await api.post<{ removed: Record<string, number> }>('/data/clear', { target: confirm });
    toast(`Removed ${Object.values(r.removed).reduce((a, b) => a + b, 0)} item(s)`); setConfirm(null); refreshMeta();
  };
  const exportAll = async () => { try { download('iphone-smart-hub-export.json', await api.get('/data/export')); } catch (e: any) { toast(e.message, 'err'); } };

  return (
    <>
      <PageHeader title="Settings" crumbs={[{ label: 'System' }, { label: 'Settings' }]} />
      <Tabs<Tab> value={tab} onChange={(t) => { setTab(t); setParams({ tab: t }, { replace: true }); }} items={[
        { id: 'general', label: 'General' }, { id: 'appearance', label: 'Appearance' }, { id: 'automation', label: 'Automation' }, { id: 'security', label: 'Security' }, { id: 'data', label: 'Data management' }]} />
      <div className="mt-4 max-w-2xl space-y-4">
        {tab === 'general' && (
          <Panel title="General">
            <div className="space-y-4">
              <Field label="Display name"><div className="flex gap-2"><input className="field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /><button className="btn" disabled={!name.trim() || name === settings.displayName} onClick={() => patch({ displayName: name.trim() })}>Save</button></div></Field>
              <Field label="Time zone" hint="Used for dates and analytics day boundaries.">
                <select className="field" value={settings.timezone} onChange={(e) => patch({ timezone: e.target.value })}>{[...new Set([settings.timezone, ...TZ])].map((z) => <option key={z}>{z}</option>)}</select>
              </Field>
              <Field label="Language" hint="Interface is English in Phase 1; the AI replies in the language you write. Full i18n is planned for Phase 2."><select className="field" disabled><option>English</option></select></Field>
              <div className="text-xs text-mute">Storage backend: <b>{meta?.storage === 'mongodb' ? 'MongoDB' : 'JSON file'}</b></div>
            </div>
          </Panel>
        )}
        {tab === 'appearance' && (
          <Panel title="Appearance">
            <Field label="Theme"><Segmented value={settings.theme} onChange={(v) => patch({ theme: v })} items={[{ id: 'dark', label: 'Dark' }, { id: 'light', label: 'Light' }, { id: 'system', label: 'System' }]} /></Field>
          </Panel>
        )}
        {tab === 'automation' && (
          <Panel title="Automation">
            <div className="flex items-start justify-between gap-4"><div><div className="text-sm font-medium">Use live AI in test runs</div><div className="text-xs text-mute">AI nodes call your default provider (uses your API quota). Everything else stays simulated.</div></div><Switch checked={settings.liveAIInDemo} onChange={(v) => patch({ liveAIInDemo: v })} label="Live AI in test runs" /></div>
            <p className="mt-4 text-xs text-mute">Server-side schedulers and real HTTP execution are not part of Phase 1 (see README &gt; Roadmap).</p>
          </Panel>
        )}
        {tab === 'security' && (
          <Panel title="Webhook token">
            <p className="mb-3 text-sm text-mute">iOS Shortcuts (or n8n) call <code className="kbd">POST {hook.data?.urlTemplate}</code> with the header <code className="kbd">x-hook-token</code>. Only <b>active</b> workflows can be triggered. Treat the token like a password.</p>
            <div className="flex gap-2"><input readOnly className="field font-mono text-xs" value={hook.data?.token ?? ''} onFocus={(e) => e.target.select()} /><button className="btn" onClick={() => hook.data && copy(hook.data.token)} aria-label="Copy"><Copy size={15} /></button></div>
            <button className="btn btn-danger btn-sm mt-3" onClick={async () => { await api.post('/settings/hook/regenerate'); hook.reload(); toast('Token regenerated; update your Shortcuts'); }}><RefreshCw size={13} /> Regenerate</button>
            <p className="mt-4 text-xs text-mute">Sign-in is a single admin account configured in the server .env. AI keys are encrypted at rest and never sent to the browser.</p>
          </Panel>
        )}
        {tab === 'data' && (
          <Panel title="Data management">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><div><div className="text-sm font-medium">Export all data</div><div className="text-xs text-mute">JSON, without API keys.</div></div><button className="btn" onClick={exportAll}><Download size={15} /> Export</button></div>
              {([['demo', 'Remove demo data', 'Deletes only the sample items tagged DEMO.'], ['history', 'Clear automation history', 'Deletes all execution records.'], ['activities', 'Clear activity logs', 'Deletes the activity log.'], ['conversations', 'Clear AI conversations', 'Deletes all chats.']] as const).map(([k, t, d]) => (
                <div key={k} className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3"><div><div className="text-sm font-medium">{t}</div><div className="text-xs text-mute">{d}{k === 'demo' && !meta?.hasDemo && ' (none present)'}</div></div><button className="btn btn-danger" onClick={() => setConfirm(k)}><Trash2 size={15} /> Clear</button></div>
              ))}
            </div>
          </Panel>
        )}
      </div>
      <Confirm open={!!confirm} title="Are you sure?" message="This cannot be undone." confirmLabel="Clear" onCancel={() => setConfirm(null)} onConfirm={clear} />
    </>
  );
}

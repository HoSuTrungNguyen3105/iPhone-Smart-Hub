import { useState } from 'react';
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, PlugZap, ShieldCheck, Star, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import type { Provider } from '../lib/types';
import { useApp } from '../context/app';
import { Badge, ErrorBox, Field, Loading, Modal, PageHeader, Spinner, StatusBadge, Switch } from '../components/ui';
import { timeAgo } from '../lib/utils';

export default function Integrations() {
  const { toast, saveSettings } = useApp();
  const { data, error, loading, reload } = useFetch<Provider[]>('/providers');
  const [edit, setEdit] = useState<Provider | null>(null);
  const [form, setForm] = useState({ model: '', baseUrl: '' });
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState('');

  const open = (p: Provider) => { setEdit(p); setForm({ model: p.model, baseUrl: p.baseUrl }); };
  const save = async () => {
    if (!edit) return;
    setSaving(true);
    try {
      await api.put(`/providers/${edit.id}`, { model: form.model, baseUrl: form.baseUrl });
      toast('Provider settings saved'); setEdit(null); reload();
    } catch (e: any) { toast(e.message, 'err'); } finally { setSaving(false); }
  };
  const test = async (p: Provider) => {
    setTesting(p.id);
    try {
      const r = await api.post<{ ok: boolean; error: string; ms: number }>(`/providers/${p.id}/test`);
      toast(r.ok ? `${p.name}: connected (${r.ms} ms)` : `${p.name}: ${r.error}`, r.ok ? 'ok' : 'err'); reload();
    } catch (e: any) { toast(e.message, 'err'); } finally { setTesting(''); }
  };
  const toggle = async (p: Provider, enabled: boolean) => { try { await api.put(`/providers/${p.id}`, { enabled }); reload(); } catch (e: any) { toast(e.message, 'err'); } };
  const makeDefault = async (p: Provider) => { try { await saveSettings({ defaultProvider: p.id }); toast(`${p.name} is now the default`); reload(); } catch (e: any) { toast(e.message, 'err'); } };

  return (
    <>
      <PageHeader title="AI Integrations" crumbs={[{ label: 'AI Center' }, { label: 'AI Integrations' }]}
        subtitle="Requests go straight from this tab to the provider you choose — there is no server in the middle. API keys are read from the project .env file, not entered here." />

      <div className="mb-4 flex flex-wrap items-start gap-2 rounded-lg border border-info/30 bg-info/10 px-3.5 py-2.5 text-sm text-info">
        <ShieldCheck size={15} className="mt-0.5 shrink-0" />
        <span><b>Keys come from .env.</b> Set each provider's key in the project's <code>.env</code> file (for example <code>VITE_OPENAI_API_KEY</code> — see <code>.env.example</code>), then restart <code>npm run dev</code> or rebuild. Keys are never entered in this UI and are never stored in localStorage. Note: Vite embeds <code>VITE_*</code> values in the built bundle, so only use keys meant for your own browser.</span>
      </div>
      <div className="mb-4 flex flex-wrap items-start gap-2 rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-sm text-warn">
        <AlertTriangle size={15} className="mt-0.5 shrink-0" />
        <span><b>Some providers block browser requests (CORS).</b> If “Test connection” reports a network error, use a provider that allows browser calls or add an OpenAI-compatible proxy URL under the Custom provider.</span>
      </div>

      {loading && !data ? <Loading /> : error || !data ? <ErrorBox message={error || 'No data'} onRetry={reload} /> : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.map((p) => (
            <article key={p.id} className="glass flex flex-col gap-3 rounded-xl p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><h3 className="flex items-center gap-2 font-semibold">{p.name}{p.isDefault && <Badge tone="accent"><Star size={10} /> default</Badge>}</h3><div className="truncate font-mono text-xs text-mute">{p.model || 'no model set'}</div></div>
                <Switch checked={p.enabled} onChange={(v) => toggle(p, v)} label={`Enable ${p.name}`} />
              </div>
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center justify-between"><span className="text-mute">API key</span>
                  {p.hasKey ? <span className="flex items-center gap-1 text-good"><KeyRound size={13} />configured via .env</span> : <span className="text-mute">not set in .env</span>}</div>
                <div className="flex items-center justify-between"><span className="text-mute">Connection</span><StatusBadge status={p.status} /></div>
                {p.lastTestedAt && <div className="text-xs text-mute">Tested {timeAgo(p.lastTestedAt)}</div>}
                {p.status === 'error' && p.lastError && <div className="flex items-start gap-1.5 rounded-md border border-bad/30 bg-bad/10 p-2 text-xs text-bad"><XCircle size={13} className="mt-0.5 shrink-0" /><span className="break-words">{p.lastError}</span></div>}
                {p.status === 'connected' && <div className="flex items-center gap-1.5 text-xs text-good"><CheckCircle2 size={13} /> Test request succeeded</div>}
              </div>
              <div className="mt-auto flex flex-wrap gap-2">
                <button className="btn btn-sm" onClick={() => open(p)}>Configure</button>
                <button className="btn btn-sm" disabled={!p.hasKey || testing === p.id} onClick={() => test(p)}>{testing === p.id ? <Loader2 size={13} className="animate-spin" /> : <PlugZap size={13} />} Test connection</button>
                <button className="btn btn-sm ml-auto" disabled={p.isDefault || !p.hasKey} onClick={() => makeDefault(p)}>Set default</button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={`Configure ${edit?.name}`}
        footer={<><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner />}Save</button></>}>
        {edit && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }} autoComplete="off">
            <Field label="API key" hint="Keys are no longer entered here.">
              <div className="rounded-md border border-line bg-raised/40 p-2.5 text-xs text-mute">
                {edit.hasKey
                  ? <>A key is configured via <code className="font-mono text-ink">{edit.envVar}</code> in the project <code>.env</code> file.</>
                  : <>No key found. Add <code className="font-mono text-ink">{edit.envVar}=…</code> to the project <code>.env</code> file (see <code>.env.example</code>).</>}
                {' '}Then restart <code>npm run dev</code> or rebuild for it to take effect. The key value is never shown here.
              </div>
            </Field>
            <Field label="Model"><input className="field font-mono" list="models" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} /><datalist id="models">{edit.suggestions.map((m) => <option key={m} value={m} />)}</datalist></Field>
            <Field label="Base URL" hint={edit.id === 'custom' ? 'Any OpenAI-compatible endpoint, e.g. https://host/v1. Useful when a provider blocks browser CORS.' : 'Change only for proxies. The browser calls this URL directly.'}><input className="field font-mono text-xs" value={form.baseUrl} onChange={(e) => setForm({ ...form, baseUrl: e.target.value })} placeholder="https://…" /></Field>
            <div className="rounded-md border border-line bg-raised/40 p-2.5 text-xs text-mute">
              Model and base URL are still editable here and are saved on the server. API keys live in the server <code>.env</code> or encrypted provider storage.
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

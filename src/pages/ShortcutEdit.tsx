import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Save, Sparkles, Trash2, X } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import type { Shortcut, ShortcutInput } from '../lib/types';
import { AIChatPanel } from '../components/studio/AIChatPanel';
import { useApp } from '../context/app';
import { Badge, Confirm, DemoTag, ErrorBox, Field, Loading, PageHeader, Panel, Spinner } from '../components/ui';
import { timeAgo } from '../lib/utils';

export default function ShortcutEdit() {
  const { toast } = useApp();
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const isNew = !id || id === 'new';
  const { data: shortcut, error, loading } = useFetch<Shortcut>(isNew ? null : `/shortcuts/${id}`);
  const [saving, setSaving] = useState(false);
  const [del, setDel] = useState<boolean>(false);

  const blank: ShortcutInput = { name: '', category: 'General', description: '', status: 'active', favorite: false, inputTemplate: '', hotkey: '', actions: [] };

  if (isNew) {
    const initial: ShortcutInput = searchParams.get('gen') === '1'
      ? {
        name: searchParams.get('name') || '',
        category: searchParams.get('category') || 'General',
        description: searchParams.get('description') || '',
        status: (searchParams.get('status') as 'active' | 'inactive') || 'active',
        favorite: false,
        inputTemplate: searchParams.get('inputTemplate') || '',
        hotkey: searchParams.get('hotkey') || '',
        actions: [],
      }
      : blank;
    return (
      <>
        <PageHeader title="New shortcut" crumbs={[{ label: 'Automation' }, { label: 'My Shortcuts', to: '/shortcuts' }, { label: 'New' }]}
          subtitle="Create a new iPhone Shortcut entry. The name must match the Shortcut exactly as it appears in the Shortcuts app on your iPhone." />
        <ShortcutForm
          initial={initial}
          onSave={async (input) => {
            setSaving(true);
            try {
              await api.post<Shortcut>('/shortcuts', input);
              toast('Shortcut created');
              nav('/shortcuts', { replace: true });
            } catch (e: any) {
              toast(e.message, 'err');
            } finally {
              setSaving(false);
            }
          }}
        />
      </>
    );
  }

  if (loading && !shortcut) return <Loading label="Loading shortcut…" />;
  if (error || !shortcut) return <ErrorBox message={error || 'Shortcut not found'} />;

  return (
    <>
      <PageHeader title={shortcut.name} crumbs={[{ label: 'Automation' }, { label: 'My Shortcuts', to: '/shortcuts' }, { label: shortcut.name }]}
        subtitle={shortcut.source === 'demo' ? <span className="flex items-center gap-2"><DemoTag /> Sample shortcut shipped with the app. Edits you save become yours.</span> : undefined}
        actions={
          <div className="flex items-center gap-2">
            <Link to={`/shortcuts?run=${encodeURIComponent(shortcut.name)}`} className="btn btn-ghost" title="Run shortcut"><X size={16} /><span className="hidden sm:inline">Run</span></Link>
            <button className="btn btn-danger" onClick={() => setDel(true)}><Trash2 size={16} /> Delete</button>
          </div>
        } />
      <Panel flush>
        <div className="grid gap-4 md:grid-cols-12">
          <div className="min-w-0 md:col-span-8">
            <ShortcutForm
              initial={shortcut}
              onSave={async (input) => {
                setSaving(true);
                try {
                  await api.put<Shortcut>(`/shortcuts/${shortcut.id}`, input);
                  toast('Shortcut updated');
                  nav('/shortcuts', { replace: true });
                } catch (e: any) {
                  toast(e.message, 'err');
                } finally {
                  setSaving(false);
                }
              }}
            />
          </div>
          <div className="min-w-0 md:col-span-4">
            <Panel title="Details">
              <div className="space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-mute">ID</span><span className="font-mono text-xs break-all">{shortcut.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-mute">Status</span><Badge tone={shortcut.status === 'active' ? 'good' : 'mute'}>{shortcut.status}</Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-mute">Favorite</span><span>{shortcut.favorite ? 'Yes' : 'No'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-mute">Source</span><Badge tone={shortcut.source === 'demo' ? 'warn' : 'mute'}>{shortcut.source}</Badge>
                </div>
                <div className="flex justify-between">
                  <span className="text-mute">Created</span><span className="text-mute">{timeAgo(shortcut.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-mute">Updated</span><span className="text-mute">{timeAgo(shortcut.updatedAt)}</span>
                </div>
                {shortcut.lastUsedAt && (
                  <div className="flex justify-between">
                    <span className="text-mute">Last used</span><span className="text-mute">{timeAgo(shortcut.lastUsedAt)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-mute">Run count</span><span className="font-mono">{shortcut.runCount}</span>
                </div>
              </div>
            </Panel>
            <Panel title="Run on iPhone">
              <p className="text-xs text-mute mb-3">Opens the Shortcuts app on your iPhone through the URL scheme. iOS will ask for confirmation.</p>
              <div className="flex items-center gap-2 bg-raised border border-line rounded p-2">
                <span className="font-mono text-xs text-mute truncate flex-1 min-w-0">shortcuts://run-shortcut?name={encodeURIComponent(shortcut.name)}</span>
                <button className="btn btn-ghost btn-sm" title="Copy URL" onClick={() => navigator.clipboard.writeText(`shortcuts://run-shortcut?name=${encodeURIComponent(shortcut.name)}`).then(() => toast('Copied'))}><X size={14} /></button>
              </div>
              <p className="text-xs text-mute mt-2">Create an iOS Personal Automation that opens this URL when you want to trigger it from the phone.</p>
            </Panel>
          </div>
        </div>
      </Panel>

      <Confirm open={del} title="Delete shortcut?" message={<>“{shortcut.name}” will be removed from this browser.</>} onCancel={() => setDel(false)}
        onConfirm={() => {
          api.del(`/shortcuts/${shortcut.id}`).then(() => { toast('Shortcut deleted'); setDel(false); nav('/shortcuts', { replace: true }); }).catch((e: any) => { toast(e.message, 'err'); setDel(false); });
        }} />
    </>
  );
}

function ShortcutForm({ initial, onSave }: { initial: ShortcutInput; onSave: (input: ShortcutInput) => void }) {
  const [form, setForm] = useState<ShortcutInput>(initial);
  const [saving, setSaving] = useState(false);

  return (
    <form className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      setSaving(true);
      Promise.resolve().then(() => { onSave(form); setSaving(false); });
    }}>
      <Field label="Name" hint="Must match the Shortcut's exact name in the Shortcuts app.">
        <input className="field" autoFocus value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <Field label="Category"><input className="field" value={form.category} maxLength={40} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
      <Field label="Description"><textarea className="field min-h-24 resize-y" value={form.description} maxLength={300} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Status"><select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={form.favorite} onChange={(e) => setForm({ ...form, favorite: e.target.checked })} /> Favorite</label>
      </div>
      <Field label="Input template" hint="Optional text sent when the shortcut runs. Appended to shortcuts://run-shortcut?name=…&input=text&text=…"><textarea className="field min-h-24 resize-y" value={form.inputTemplate} maxLength={1000} onChange={(e) => setForm({ ...form, inputTemplate: e.target.value })} /></Field>
      <Field label="Keyboard shortcut" hint="Example: Ctrl+Shift+S. Press this key combo anywhere in the app to run the shortcut.">
        <input className="field" value={form.hotkey} maxLength={40} onChange={(e) => setForm({ ...form, hotkey: e.target.value })} />
      </Field>

      <Field label="Action steps" hint="The steps this Shortcut runs on the iPhone, in order. Ask the AI Assistant below to build them, or they stay empty for a plain catalogue entry.">
        {(form.actions || []).length === 0 ? (
          <p className="text-xs text-mute">No steps yet.</p>
        ) : (
          <div className="space-y-1.5">
            {(form.actions || []).map((a, i) => (
              <div key={i} className="rounded-md border border-line/60 bg-panel/60 px-2.5 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium flex-1">{a.name || a.type}</span>
                  <button type="button" className="btn btn-ghost btn-sm" title="Remove step" aria-label={`Remove step ${a.name || a.type}`}
                    onClick={() => setForm({ ...form, actions: (form.actions || []).filter((_, j) => j !== i) })}>
                    <Trash2 size={13} />
                  </button>
                </div>
                {a.description && <div className="mt-0.5 text-[11px] text-mute">{a.description}</div>}
                {Object.entries(a.config || {}).length > 0 && (
                  <div className="mt-1.5 space-y-1">
                    {Object.entries(a.config || {}).map(([k, v]) => (
                      <div key={k} className="flex items-baseline gap-2 text-[11px]">
                        <span className="shrink-0 text-mute">{k}</span>
                        <span className="min-w-0 flex-1 rounded border border-line/50 bg-raised/50 px-1.5 py-0.5 break-words">{typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Field>

      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-medium">
          <Sparkles size={14} className="text-accent" /> AI Assistant
          <span className="text-xs font-normal text-mute">Describe what the Shortcut should do — chat, get steps, then Apply them to this form.</span>
        </div>
        <div className="h-[540px] overflow-hidden rounded-lg border border-line/70 [&>*]:border-r-0">
          <AIChatPanel
            shortcutContext={{ name: form.name, description: form.description, actions: form.actions || [] }}
            onApplyShortcut={(s) => setForm((f) => ({
              ...f,
              name: s.name || f.name,
              description: s.description || f.description,
              actions: s.actions,
            }))}
          />
        </div>
      </div>

      <div className="flex justify-end pt-3">
        <button className="btn btn-primary" disabled={saving}>{saving && <Spinner />}{saving ? 'Saving…' : <span><Save size={15} /> Save shortcut</span>}</button>
      </div>
    </form>
  );
}

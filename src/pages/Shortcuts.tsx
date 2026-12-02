import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Copy, Download, Edit3, ExternalLink, Play, Plus, Save, Search, Smartphone, Star, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { db } from '../lib/db';
import { useFetch, useDebounced } from '../lib/hooks';
import type { Shortcut, ShortcutInput } from '../lib/types';
import { useApp } from '../context/app';
import { Badge, Confirm, DemoTag, Empty, ErrorBox, Field, Loading, Menu, Modal, PageHeader, Panel, Spinner, StatusBadge, TableWrap } from '../components/ui';
import { cx, download, timeAgo } from '../lib/utils';

const blank: ShortcutInput = { name: '', category: 'General', description: '', status: 'active', favorite: false, inputTemplate: '' };

export default function Shortcuts() {
  const { toast } = useApp();
  const [params, setParams] = useSearchParams();
  const { data, error, loading, reload } = useFetch<Shortcut[]>('/shortcuts');
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q).toLowerCase();
  const [cat, setCat] = useState('all');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [favOnly, setFavOnly] = useState(false);
  const [edit, setEdit] = useState<{ id?: string; form: ShortcutInput } | null>(null);
  const [del, setDel] = useState<Shortcut | null>(null);
  const [saving, setSaving] = useState(false);
  const [launch, setLaunch] = useState<{ s: Shortcut; url: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { if (params.get('new')) { setEdit({ form: { ...blank } }); params.delete('new'); setParams(params, { replace: true }); } }, [params, setParams]);

  const cats = useMemo(() => [...new Set((data ?? []).map((s) => s.category))].sort(), [data]);
  const rows = useMemo(() => (data ?? []).filter((s) =>
    (cat === 'all' || s.category === cat) && (status === 'all' || s.status === status) && (!favOnly || s.favorite) &&
    (!dq || s.name.toLowerCase().includes(dq) || s.description.toLowerCase().includes(dq))), [data, cat, status, favOnly, dq]);

  const save = async () => {
    if (!edit) return;
    if (!edit.form.name.trim()) return toast('Name is required', 'err');
    setSaving(true);
    try {
      if (edit.id) await api.put(`/shortcuts/${edit.id}`, edit.form); else await api.post('/shortcuts', edit.form);
      toast(edit.id ? 'Shortcut updated' : 'Shortcut created');
      setEdit(null); reload();
    } catch (e: any) { toast(e.message, 'err'); } finally { setSaving(false); }
  };
  const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) toast(ok); reload(); } catch (e: any) { toast(e.message, 'err'); } };

  const run = async (s: Shortcut) => {
    try {
      const r = await api.post<{ url: string; shortcut: Shortcut }>(`/shortcuts/${s.id}/run`, {});
      reload();
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (ios) window.location.href = r.url; // user gesture -> iOS asks to open Shortcuts
      else setLaunch({ s, url: r.url });
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const doBackup = () => {
    // Full-app backup (same format as API Configuration > Export all data):
    // shortcuts + workflows + notes + settings + everything else in db.exportAll().
    // API keys are NOT included — they live in the project .env file.
    download(`ish-backup-${new Date().toISOString().slice(0, 10)}.json`, db.exportAll());
    db.log('data.export', 'Exported a full backup from Shortcuts');
    toast('Full backup downloaded. Move it to another machine and use Import here to restore.');
  };
  const doImport = async (f: File) => {
    try {
      const json = JSON.parse(await f.text());
      const isFullBackup = !!json && typeof json === 'object' && !Array.isArray(json) &&
        (String((json as any).format || '').startsWith('iphone-smart-hub/') ||
          (Array.isArray((json as any).shortcuts) && (Array.isArray((json as any).workflows) || !!(json as any).settings)));
      if (isFullBackup) {
        const r = db.importAll(json);
        const total = Object.values(r.imported).reduce((a, b) => a + b, 0);
        toast(`Imported full backup: ${total} record(s). Reloading…`);
        reload();
        setTimeout(() => location.reload(), 900);
        return;
      }
      const items = Array.isArray(json) ? json : json.items;
      if (!Array.isArray(items)) throw new Error('Expected {"items":[…]} or a full app backup');
      const r = await api.post<{ imported: number }>('/shortcuts/import', { items });
      toast(`Imported ${r.imported} shortcut(s)`); reload();
    } catch (e: any) { toast('Import failed: ' + e.message, 'err'); }
  };
  const doExport = async () => { try { download('shortcuts-export.json', await api.get('/shortcuts/export')); } catch (e: any) { toast(e.message, 'err'); } };

  return (
    <>
      <PageHeader title="My Shortcuts" crumbs={[{ label: 'Automation' }, { label: 'My Shortcuts' }]}
        subtitle="A catalogue of your Apple Shortcuts, stored in this browser. Launching opens the Shortcuts app on the iPhone; this app cannot see, install or remotely run them."
        actions={<>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = ''; }} />
          <button className="btn" onClick={() => file.current?.click()}><Upload size={15} /><span className="hidden sm:inline">Import</span></button>
          <button className="btn" onClick={doExport}><Download size={15} /><span className="hidden sm:inline">Export</span></button>
          <button className="btn btn-primary" onClick={doBackup} title="Download a full backup of the whole app (shortcuts, workflows, notes, settings…) to move to another machine"><Save size={15} /> Sao lưu</button>
          <button className="btn" onClick={() => setEdit({ form: { ...blank } })}><Plus size={15} /> New shortcut</button>
        </>} />

      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 border-b border-line/70 p-3">
          <div className="relative min-w-44 flex-1 sm:max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="field pl-8" placeholder="Search shortcuts…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="field !w-auto !py-1.5 text-sm" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="all">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
          <select className="field !w-auto !py-1.5 text-sm" value={status} onChange={(e) => setStatus(e.target.value as any)} aria-label="Status"><option value="all">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <button className={cx('btn btn-sm', favOnly && 'btn-primary')} onClick={() => setFavOnly((f) => !f)}><Star size={13} /> Favorites</button>
          <span className="ml-auto text-xs text-mute">{rows.length} of {data?.length ?? 0}</span>
        </div>
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : rows.length === 0 ? (
          <Empty icon={<Smartphone size={26} />} title={data?.length ? 'No shortcuts match your filters' : 'No shortcuts yet'}>
            {data?.length ? 'Clear the search or filters.' : 'Add the name of an Apple Shortcut you already have on your iPhone to launch it from here.'}
            {!data?.length && <div className="mt-3"><button className="btn btn-primary" onClick={() => setEdit({ form: { ...blank } })}><Plus size={15} /> New shortcut</button></div>}
          </Empty>
        ) : (
          <TableWrap>
            <thead className="border-b border-line/70"><tr><th className="th w-8" /><th className="th">Name</th><th className="th">Category</th><th className="th">Status</th><th className="th">Last used</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line/50">
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-line/20">
                  <td className="td pr-0"><button onClick={() => act(() => api.patch(`/shortcuts/${s.id}/favorite`))} aria-label={s.favorite ? 'Unfavorite' : 'Favorite'} aria-pressed={s.favorite}><Star size={16} className={s.favorite ? 'fill-warn text-warn' : 'text-mute hover:text-ink'} /></button></td>
                  <td className="td"><div className="flex items-center gap-2"><span className="font-medium">{s.name}</span>{s.source === 'demo' && <DemoTag />}</div>{s.description && <div className="max-w-md truncate text-xs text-mute">{s.description}</div>}</td>
                  <td className="td"><Badge>{s.category}</Badge></td>
                  <td className="td"><StatusBadge status={s.status} /></td>
                  <td className="td whitespace-nowrap text-xs text-mute">{timeAgo(s.lastUsedAt)}<div>{s.runCount} launches</div></td>
                  <td className="td"><div className="flex items-center justify-end gap-1">
                    <button className="btn btn-sm" onClick={() => run(s)} disabled={s.status === 'inactive'}><Play size={13} /> Run</button>
                    <Menu items={[
                      { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => setEdit({ id: s.id, form: { name: s.name, category: s.category, description: s.description, status: s.status, favorite: s.favorite, inputTemplate: s.inputTemplate } }) },
                      { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => act(() => api.post(`/shortcuts/${s.id}/duplicate`), 'Duplicated') },
                      { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => setDel(s) },
                    ]} />
                  </div></td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Panel>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit shortcut' : 'New shortcut'}
        footer={<><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner />}Save</button></>}>
        {edit && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <Field label="Name" hint="Must match the Shortcut's exact name in the Shortcuts app."><input className="field" autoFocus value={edit.form.name} maxLength={80} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, name: e.target.value } })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category"><input className="field" list="cats" value={edit.form.category} maxLength={40} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, category: e.target.value } })} /><datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
              <Field label="Status"><select className="field" value={edit.form.status} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, status: e.target.value as any } })}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
            </div>
            <Field label="Description"><input className="field" value={edit.form.description} maxLength={300} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, description: e.target.value } })} /></Field>
            <Field label="Default text input (optional)" hint="Passed to the Shortcut as text when launched."><input className="field" value={edit.form.inputTemplate} maxLength={1000} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, inputTemplate: e.target.value } })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.form.favorite} onChange={(e) => setEdit({ ...edit, form: { ...edit.form, favorite: e.target.checked } })} /> Favorite</label>
          </form>
        )}
      </Modal>

      <Modal open={!!launch} onClose={() => setLaunch(null)} title="Run on your iPhone"
        footer={<><button className="btn" onClick={() => setLaunch(null)}>Close</button><a className="btn btn-primary" href={launch?.url}><ExternalLink size={15} /> Try to open</a></>}>
        <p className="text-sm text-mute">You are not on an iPhone, so the <code className="kbd">shortcuts://</code> link will not work here. Open this page in Safari on your iPhone and press Run, or copy the URL below into a Shortcut or Safari on the phone.</p>
        <input readOnly className="field mt-3 font-mono text-xs" value={launch?.url ?? ''} onFocus={(e) => e.target.select()} />
        <p className="mt-2 text-xs text-mute">The launch was counted in this browser’s activity log. A website cannot confirm that iOS actually ran the Shortcut.</p>
      </Modal>

      <Confirm open={!!del} title="Delete shortcut?" message={<>“{del?.name}” will be removed from this catalogue. The Shortcut on your iPhone is not touched.</>} onCancel={() => setDel(null)}
        onConfirm={async () => { if (del) { await act(() => api.del(`/shortcuts/${del.id}`), 'Shortcut deleted'); setDel(null); } }} />
    </>
  );
}

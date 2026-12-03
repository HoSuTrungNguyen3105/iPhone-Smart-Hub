import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Copy, Download, Edit3, ExternalLink, Play, Plus, Save, Search, Smartphone, Sparkles, Star, Trash2, Upload, Wand2, X } from 'lucide-react';
import { api } from '../lib/api';
import { db } from '../lib/db';
import { useFetch, useDebounced } from '../lib/hooks';
import type { Shortcut, ShortcutInput } from '../lib/types';
import { useApp } from '../context/app';
import { Badge, Confirm, DemoTag, Empty, ErrorBox, Field, Loading, Menu, Modal, PageHeader, Panel, Spinner, StatusBadge, TableWrap } from '../components/ui';
import { cx, download, timeAgo } from '../lib/utils';
import { fetchProviderModels } from '../lib/ai/client';
import { PROVIDER_CATALOG } from '../lib/ai/providerCatalog';

export default function Shortcuts() {
  const { toast } = useApp();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { data, error, loading, reload } = useFetch<Shortcut[]>('/shortcuts');
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q).toLowerCase();
  const [cat, setCat] = useState('all');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [favOnly, setFavOnly] = useState(false);
  const [del, setDel] = useState<Shortcut | null>(null);
  const [delAll, setDelAll] = useState(false);
  const [launch, setLaunch] = useState<{ s: Shortcut; url: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  /* AI generation state */
  const [prompt, setPrompt] = useState(params.get('prompt') ?? '');
  const [providerId, setProviderId] = useState('');
  const [selectedModel, setSelectedModel] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [fetchedModels, setFetchedModels] = useState<{ id: string; name: string }[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [genBusy, setGenBusy] = useState(false);
  const [genResult, setGenResult] = useState<{ shortcut: ShortcutInput; generatedBy: string; usedAI: boolean } | null>(null);
  const providers = useFetch<{ id: string; name: string; kind: string; hasKey: boolean; enabled: boolean; isDefault: boolean }[]>('/providers');
  const usable = (providers.data ?? []).filter((p) => p.enabled && (p.hasKey || p.kind === 'ollama'));
  const def = (providers.data ?? []).find((p) => p.isDefault && usable.includes(p));
  const engine = providerId ? usable.find((p) => p.id === providerId)?.name : def?.name ?? usable[0]?.name;

  useEffect(() => { const p = params.get('prompt'); if (p) setPrompt(p); }, [params]);

  useEffect(() => {
    if (!providerId) { setFetchedModels([]); setSelectedModel(''); setCustomModel(''); return; }
    setFetchingModels(true);
    const entry = PROVIDER_CATALOG.find((p) => p.id === providerId);
    const envKey = import.meta.env[`VITE_${providerId.toUpperCase()}_API_KEY`] as string | undefined;
    const rt = {
      id: entry!.id,
      name: entry!.name,
      kind: entry!.kind,
      baseUrl: (entry!.baseUrl || '').replace(/\/+$/, ''),
      model: entry!.model,
      apiKey: envKey || '',
    };
    fetchProviderModels(rt)
      .then((models) => { setFetchedModels(models); if (models.length && !selectedModel) setSelectedModel(models[0].id); })
      .catch((e) => { toast(`Không lấy được danh sách model: ${e.message}`, 'err'); setFetchedModels([]); })
      .finally(() => setFetchingModels(false));
  }, [providerId, toast]);

  const cats = useMemo(() => [...new Set((data ?? []).map((s) => s.category))].sort(), [data]);
  const rows = useMemo(() => (data ?? []).filter((s) =>
    (cat === 'all' || s.category === cat) && (status === 'all' || s.status === status) && (!favOnly || s.favorite) &&
    (!dq || s.name.toLowerCase().includes(dq) || s.description.toLowerCase().includes(dq))), [data, cat, status, favOnly, dq]);

  const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) toast(ok); reload(); } catch (e: any) { toast(e.message, 'err'); } };

  const run = async (s: Shortcut) => {
    try {
      const r = await api.post<{ url: string; shortcut: Shortcut }>(`/shortcuts/${s.id}/run`, {});
      reload();
      const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (ios) window.location.href = r.url;
      else setLaunch({ s, url: r.url });
    } catch (e: any) { toast(e.message, 'err'); }
  };

  const doBackup = async () => {
    try {
      download(`ish-backup-${new Date().toISOString().slice(0, 10)}.json`, await api.get('/data/export'));
      toast('Full backup downloaded (from the server). Move it to another machine and use Import here to restore.');
    } catch (e: any) { toast(e.message, 'err'); }
  };
  const doImport = async (f: File) => {
    try {
      const json = JSON.parse(await f.text());
      const isFullBackup = !!json && typeof json === 'object' && !Array.isArray(json) &&
        (String((json as any).format || '').startsWith('iphone-smart-hub/') ||
          (Array.isArray((json as any).shortcuts) && (Array.isArray((json as any).workflows) || !!(json as any).settings)));
      if (isFullBackup) {
        const r = await db.importAll(json);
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

  const generate = async () => {
    if (prompt.trim().length < 3) return;
    setGenBusy(true);
    try {
      const r = await api.post<{ shortcut: ShortcutInput; generatedBy: string; usedAI: boolean }>('/ai/generate-shortcut', { prompt: prompt.trim(), providerId: providerId || undefined, modelId: (selectedModel || customModel) || undefined });
      setGenResult(r);
      if (!r.usedAI) toast('Generated with the built-in rule engine (no AI provider connected).', 'info');
    } catch (e: any) {
      toast(e.message, 'err');
    } finally { setGenBusy(false); }
  };

  const saveGenerated = () => {
    if (!genResult) return;
    setGenResult(null);
    nav(`/shortcuts/new?gen=1&name=${encodeURIComponent(genResult.shortcut.name)}&category=${encodeURIComponent(genResult.shortcut.category)}&description=${encodeURIComponent(genResult.shortcut.description)}&status=${encodeURIComponent(genResult.shortcut.status)}&inputTemplate=${encodeURIComponent(genResult.shortcut.inputTemplate)}&hotkey=${encodeURIComponent(genResult.shortcut.hotkey || '')}`);
  };

  const EXAMPLES = [
    'Bật chế độ tiết kiệm pin khi xuống 20%',
    'Mỗi sáng 7h, mở nhạc và đọc tin nhắn',
    'Gửi tin nhắn chào buổi sáng cho gia đình',
    'Tắt Wi-Fi và Bluetooth khi về nhà',
    'Mở ánh sáng phòng ngủ vào tối',
  ];

  return (
    <>
      <PageHeader title="My Shortcuts" crumbs={[{ label: 'Automation' }, { label: 'My Shortcuts' }]}
        subtitle="A catalogue of your Apple Shortcuts, stored in this browser. Launching opens the Shortcuts app on the iPhone; this app cannot see, install or remotely run them."
        actions={<>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) doImport(f); e.target.value = ''; }} />
          <button className="btn" onClick={() => file.current?.click()}><Upload size={15} /><span className="hidden sm:inline">Import</span></button>
          <button className="btn" onClick={doExport}><Download size={15} /><span className="hidden sm:inline">Export</span></button>
          <button className="btn btn-primary" onClick={doBackup} title="Download a full backup of the whole app (shortcuts, workflows, notes, settings…) to move to another machine"><Save size={15} /> Sao lưu</button>
          <button className="btn btn-danger" disabled={!data?.length} onClick={() => setDelAll(true)} title="Delete every shortcut in this list"><Trash2 size={15} /><span className="hidden sm:inline">Delete all</span></button>
          <Link className="btn" to="/shortcuts/new"><Plus size={15} /> New shortcut</Link>
        </>} />

      {/* AI generate section */}
      <section className="glass mb-5 rounded-xl p-4">
        <div className="flex items-center gap-2 mb-2 font-medium text-ink">
          <Sparkles size={15} className="text-accent" /> Generate shortcut with AI
        </div>
        <label className="label" htmlFor="sc-prompt">What shortcut do you want?</label>
        <textarea id="sc-prompt" className="field min-h-24 resize-y text-base leading-relaxed" value={prompt} maxLength={2000} onChange={(e) => setPrompt(e.target.value)}
          placeholder="e.g. Bật chế độ tiết kiệm pin khi xuống 20%" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') generate(); }} />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => <button key={ex} className="rounded-full border border-line bg-raised/50 px-2.5 py-1 text-left text-xs text-mute hover:border-accent/50 hover:text-ink" onClick={() => setPrompt(ex)}>{ex.length > 56 ? ex.slice(0, 54) + '…' : ex}</button>)}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <select className="field !w-auto !py-1.5 text-sm" value={providerId} onChange={(e) => { setProviderId(e.target.value); setSelectedModel(''); setCustomModel(''); }} aria-label="AI provider">
            <option value="">Provider: default</option>
            {usable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {providerId ? (
            <div className="flex items-center gap-2 min-w-[150px]">
              {fetchingModels ? <Spinner className="w-4 h-4" /> : null}
              <select className="field !w-auto !py-1.5 text-sm flex-1" value={selectedModel || customModel} onChange={(e) => { setSelectedModel(e.target.value); setCustomModel(''); }} aria-label="AI model">
                <option value="">Default model</option>
                {fetchedModels.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <label className="flex items-end gap-1 pb-1 text-xs">
                <input type="checkbox" checked={!!customModel} onChange={(e) => { if (!e.target.checked) setCustomModel(''); }} />
                Custom
              </label>
              {customModel ? (
                <input className="field !w-auto !py-1.5 text-sm w-[120px]" value={customModel} onChange={(e) => { setSelectedModel(''); setCustomModel(e.target.value); }} placeholder="model name" />
              ) : null}
            </div>
          ) : null}
          {usable.length === 0 ? (
            <Badge tone="warn"><AlertTriangle size={11} /> No AI provider: using offline engine</Badge>
          ) : <Badge tone="accent"><X size={11} className="text-accent-ink" /> {engine}{selectedModel || customModel ? ` · ${selectedModel || customModel}` : ''}</Badge>}
          <button className="btn btn-primary ml-auto" onClick={generate} disabled={genBusy || prompt.trim().length < 3}>{genBusy ? <Spinner /> : <Wand2 size={16} />} Generate</button>
        </div>
        {genResult && !genBusy && (
          <div className="mt-4 pt-4 border-t border-line/70">
            <div className="mb-2 flex items-center gap-1 text-xs font-medium text-mute">{genResult.usedAI ? `Generated by AI · ${genResult.generatedBy.replace(/^ai:/, 'AI · ')}` : 'Generated by offline rule engine'}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Suggested name"><input className="field" value={genResult.shortcut.name} readOnly /></Field>
              <Field label="Category"><input className="field" value={genResult.shortcut.category} readOnly /></Field>
            </div>
            <Field label="Description"><textarea className="field min-h-12 resize-y" value={genResult.shortcut.description} readOnly /></Field>
            <Field label="Default text input (optional)"><textarea className="field min-h-12 resize-y" value={genResult.shortcut.inputTemplate} readOnly /></Field>
            <div className="flex justify-end pt-3">
              <button className="btn btn-primary" onClick={saveGenerated}><Save size={15} /> Add this shortcut</button>
            </div>
          </div>
        )}
      </section>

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
            {data?.length ? 'Clear the search or filters.' : 'Generate one with AI above, or add the name of an Apple Shortcut you already have on your iPhone to launch it from here.'}
            {!data?.length && <div className="mt-3"><Link className="btn btn-primary" to="/shortcuts/new"><Plus size={15} /> New shortcut</Link></div>}
          </Empty>
        ) : (
          <TableWrap>
            <thead className="border-b border-line/70"><tr><th className="th w-8" /><th className="th">Name</th><th className="th">Category</th><th className="th">Status</th><th className="th">Hotkey</th><th className="th">Last used</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line/50">
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-line/20">
                  <td className="td pr-0"><button onClick={() => act(() => api.patch(`/shortcuts/${s.id}/favorite`))} aria-label={s.favorite ? 'Unfavorite' : 'Favorite'} aria-pressed={s.favorite}><Star size={16} className={s.favorite ? 'fill-warn text-warn' : 'text-mute hover:text-ink'} /></button></td>
                  <td className="td"><div className="flex items-center gap-2"><span className="font-medium">{s.name}</span>{s.source === 'demo' && <DemoTag />}</div>{s.description && <div className="max-w-md truncate text-xs text-mute">{s.description}</div>}</td>
                  <td className="td"><Badge>{s.category}</Badge></td>
                  <td className="td"><StatusBadge status={s.status} /></td>
                  <td className="td font-mono text-xs text-mute">{s.hotkey || '—'}</td>
                  <td className="td whitespace-nowrap text-xs text-mute">{timeAgo(s.lastUsedAt)}<div>{s.runCount} launches</div></td>
                  <td className="td"><div className="flex items-center justify-end gap-1">
                    <button className="btn btn-sm" onClick={() => run(s)} disabled={s.status === 'inactive'}><Play size={13} /> Run</button>
                    <Menu items={[
                      { label: 'Edit', icon: <Edit3 size={14} />, onClick: () => nav(`/shortcuts/${s.id}/edit`) },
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

      <Modal open={!!launch} onClose={() => setLaunch(null)} title="Run on your iPhone"
        footer={<><button className="btn" onClick={() => setLaunch(null)}>Close</button><a className="btn btn-primary" href={launch?.url}><ExternalLink size={15} /> Try to open</a></>}>
        <p className="text-sm text-mute">You are not on an iPhone, so the <code className="kbd">shortcuts://</code> link will not work here. Open this page in Safari on your iPhone and press Run, or copy the URL below into a Shortcut or Safari on the phone.</p>
        <input readOnly className="field mt-3 font-mono text-xs" value={launch?.url ?? ''} onFocus={(e) => e.target.select()} />
        <p className="mt-2 text-xs text-mute">The launch was counted in this browser’s activity log. A website cannot confirm that iOS actually ran the Shortcut.</p>
      </Modal>

      <Confirm open={!!del} title="Delete shortcut?" message={<>“{del?.name}” will be removed from this catalogue. The Shortcut on your iPhone is not touched.</>} onCancel={() => setDel(null)}
        onConfirm={async () => { if (del) { await act(() => api.del(`/shortcuts/${del.id}`), 'Shortcut deleted'); setDel(null); } }} />

      <Confirm open={delAll} title="Delete all shortcuts?" confirmLabel="Delete all"
        message={<>All <b className="text-ink">{data?.length ?? 0} shortcut(s)</b> in this list will be permanently deleted. This cannot be undone. The Shortcuts on your iPhone are not touched.</>}
        onCancel={() => setDelAll(false)}
        onConfirm={async () => { await act(() => api.del('/shortcuts'), `Deleted all ${data?.length ?? 0} shortcuts`); setDelAll(false); }} />
    </>
  );
}

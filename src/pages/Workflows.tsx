import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Copy, Edit3, Plus, Search, Trash2, Workflow as WfIcon } from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import type { Workflow, WorkflowDraft } from '../lib/types';
import { useApp } from '../context/app';
import { Confirm, DemoTag, Empty, ErrorBox, Loading, Menu, PageHeader, Panel, StatusBadge, SupportBadge, TableWrap, Badge } from '../components/ui';
import { Workbench } from '../components/flow/Workbench';
import { timeAgo } from '../lib/utils';

export function WorkflowList() {
  const { toast } = useApp();
  const nav = useNavigate();
  const { data, error, loading, reload } = useFetch<Workflow[]>('/workflows');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [del, setDel] = useState<Workflow | null>(null);
  const rows = useMemo(() => (data ?? []).filter((w) => (status === 'all' || w.status === status) && (!q || w.name.toLowerCase().includes(q.toLowerCase()))), [data, q, status]);
  const act = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); reload(); } catch (e: any) { toast(e.message, 'err'); } };
  return (
    <>
      <PageHeader title="Workflow Studio" crumbs={[{ label: 'Automation' }, { label: 'Workflow Studio' }]}
        subtitle="Build workflows visually with nodes. Test runs simulate each step locally; HTTP and AI nodes can go live when you enable them."
        actions={<><Link className="btn" to="/composer">Generate with AI</Link><Link className="btn btn-primary" to="/workflows/new"><Plus size={15} /> New workflow</Link></>} />
      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 border-b border-line/70 p-3">
          <div className="relative min-w-44 flex-1 sm:max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="field pl-8" placeholder="Search workflows…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="field !w-auto !py-1.5 text-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="all">Any status</option><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></select>
        </div>
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : rows.length === 0 ? (
          <Empty icon={<WfIcon size={26} />} title={data?.length ? 'No workflows match' : 'No workflows yet'}>Create one from a sentence in the AI Action Composer, or start from a blank canvas.</Empty>
        ) : (
          <TableWrap>
            <thead className="border-b border-line/70"><tr><th className="th">Name</th><th className="th">Status</th><th className="th">Steps</th><th className="th">Needs</th><th className="th">Updated</th><th className="th text-right">Actions</th></tr></thead>
            <tbody className="divide-y divide-line/50">
              {rows.map((w) => {
                const levels = [...new Set(w.nodes.map((n) => n.support).filter(Boolean))];
                return (
                  <tr key={w.id} className="cursor-pointer hover:bg-line/20" onClick={() => nav(`/workflows/${w.id}`)}>
                    <td className="td"><div className="flex items-center gap-2"><span className="font-medium">{w.name}</span>{w.source === 'demo' && <DemoTag />}</div><div className="max-w-md truncate text-xs text-mute">{w.description}</div></td>
                    <td className="td"><StatusBadge status={w.status} /></td>
                    <td className="td font-mono text-xs">{w.nodes.length}</td>
                    <td className="td"><div className="flex max-w-[220px] flex-wrap gap-1">{levels.map((l) => <SupportBadge key={l} level={l} short />)}</div></td>
                    <td className="td whitespace-nowrap text-xs text-mute">{timeAgo(w.updatedAt)}</td>
                    <td className="td text-right" onClick={(e) => e.stopPropagation()}>
                      <Menu items={[
                        { label: 'Open', icon: <Edit3 size={14} />, onClick: () => nav(`/workflows/${w.id}`) },
                        { label: 'Duplicate', icon: <Copy size={14} />, onClick: () => act(() => api.post(`/workflows/${w.id}/duplicate`), 'Duplicated') },
                        { label: 'Delete', icon: <Trash2 size={14} />, danger: true, onClick: () => setDel(w) },
                      ]} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Panel>
      <Confirm open={!!del} title="Delete workflow?" message={<>“{del?.name}” and its definition will be removed. Past run history stays.</>} onCancel={() => setDel(null)}
        onConfirm={async () => { if (del) { await act(() => api.del(`/workflows/${del.id}`), 'Workflow deleted'); setDel(null); } }} />
    </>
  );
}

const EMPTY: WorkflowDraft = {
  name: 'Untitled workflow', description: '', status: 'draft', edges: [],
  nodes: [{ id: 'start', type: 'trigger', label: 'Manual start', config: { triggerKind: 'manual', schedule: '', event: '' }, position: { x: 40, y: 80 }, support: 'web' }],
};

export function WorkflowEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const { data, error, loading, reload } = useFetch<Workflow>(isNew ? null : `/workflows/${id}`);
  const nav = useNavigate();
  return (
    <>
      <PageHeader title={isNew ? 'New workflow' : data?.name ?? 'Workflow'} crumbs={[{ label: 'Automation' }, { label: 'Workflow Studio', to: '/workflows' }, { label: isNew ? 'New' : 'Edit' }]}
        subtitle={data?.source === 'demo' ? <span className="flex items-center gap-2"><DemoTag /> Sample workflow shipped with the app. Edits you save become yours.</span> : data?.generatedBy && data.generatedBy !== 'seed' ? <Badge tone="accent">Created via {data.generatedBy.replace(/^ai:/, 'AI · ')}</Badge> : undefined} />
      {isNew ? (
        <Workbench key="new" initial={EMPTY} onSaved={(wf) => nav(`/workflows/${wf.id}`, { replace: true })} />
      ) : loading && !data ? <Loading /> : error || !data ? <ErrorBox message={error || 'Not found'} onRetry={reload} /> : (
        <Workbench key={data.id} initial={data} workflowId={data.id} />
      )}
    </>
  );
}

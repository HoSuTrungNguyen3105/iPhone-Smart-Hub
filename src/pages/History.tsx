import { useState } from 'react';
import { History as HistoryIcon } from 'lucide-react';
import { useFetch } from '../lib/hooks';
import type { Execution } from '../lib/types';
import { Badge, DemoTag, Empty, ErrorBox, Loading, Modal, PageHeader, Panel, StatusBadge, TableWrap } from '../components/ui';
import { ExecutionView } from '../components/flow/ExecutionView';
import { fmtDateTime, fmtMs } from '../lib/utils';

export default function HistoryPage() {
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  const { data, error, loading, reload } = useFetch<Execution[]>(`/executions?${qs}`);
  const [open, setOpen] = useState<Execution | null>(null);
  return (
    <>
      <PageHeader title="Automation History" crumbs={[{ label: 'Automation' }, { label: 'Automation History' }]} subtitle="Every test, trigger and scheduled run is stored on the server (MongoDB). HTTP and AI nodes only touch the network when you enable live execution." />
      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 border-b border-line/70 p-3">
          {[['', 'All'], ['success', 'Success'], ['failed', 'Failed'], ['running', 'Running']].map(([v, l]) => (
            <button key={v} className={`btn btn-sm ${status === v ? 'btn-primary' : ''}`} onClick={() => setStatus(v)}>{l}</button>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-2 text-xs text-mute">
            <label className="flex items-center gap-1.5">From <input type="date" className="field !w-auto !py-1" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
            <label className="flex items-center gap-1.5">To <input type="date" className="field !w-auto !py-1" value={to} onChange={(e) => setTo(e.target.value)} /></label>
            {(from || to) && <button className="btn btn-sm" onClick={() => { setFrom(''); setTo(''); }}>Clear</button>}
          </div>
        </div>
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : !data?.length ? <Empty icon={<HistoryIcon size={26} />} title="No executions" >Run “Test workflow” in the Studio or Composer.</Empty> : (
          <TableWrap>
            <thead className="border-b border-line/70"><tr><th className="th">Workflow</th><th className="th">Started</th><th className="th">Duration</th><th className="th">Status</th><th className="th">Result / error</th></tr></thead>
            <tbody className="divide-y divide-line/50">
              {data.map((e) => (
                <tr key={e.id} className="cursor-pointer hover:bg-line/20" onClick={() => setOpen(e)}>
                  <td className="td"><div className="flex items-center gap-2"><span className="font-medium">{e.workflowName}</span>{e.source === 'demo' && <DemoTag />}</div><div className="text-xs text-mute">{e.trigger}</div></td>
                  <td className="td whitespace-nowrap text-xs text-mute">{fmtDateTime(e.startedAt)}</td>
                  <td className="td font-mono text-xs">{fmtMs(e.durationMs)}</td>
                  <td className="td"><StatusBadge status={e.status} /></td>
                  <td className="td max-w-xs truncate text-xs text-mute">{e.error || e.result || '—'}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Panel>
      <Modal open={!!open} onClose={() => setOpen(null)} wide title={<span className="flex items-center gap-2">{open?.workflowName} {open?.source === 'demo' && <Badge tone="warn">seed data</Badge>}</span>}>
        {open && (open.steps.length || open.source !== 'demo' ? <ExecutionView ex={open} /> : <div className="space-y-2 text-sm"><StatusBadge status={open.status} /><p className="text-mute">{open.result || open.error}</p><p className="text-xs text-mute">This is a seeded sample entry without step details.</p></div>)}
      </Modal>
    </>
  );
}

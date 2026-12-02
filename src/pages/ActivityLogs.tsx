import { useState } from 'react';
import { useFetch, useDebounced } from '../lib/hooks';
import type { Activity } from '../lib/types';
import { Badge, DemoTag, Empty, ErrorBox, Loading, PageHeader, Panel, TableWrap } from '../components/ui';
import { fmtDateTime } from '../lib/utils';
import { ScrollText, Search } from 'lucide-react';

const GROUPS = [['', 'All'], ['shortcut', 'Shortcuts'], ['workflow', 'Workflows'], ['ai', 'AI'], ['provider', 'Providers'], ['settings', 'Settings'], ['auth', 'Auth'], ['data', 'Data']] as const;

export default function ActivityLogs() {
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q).toLowerCase();
  const { data, error, loading, reload } = useFetch<Activity[]>(`/activities?limit=300${type ? `&type=${type}` : ''}`);
  const rows = (data ?? []).filter((a) => !dq || a.message.toLowerCase().includes(dq) || a.type.includes(dq));
  return (
    <>
      <PageHeader title="Activity Logs" crumbs={[{ label: 'Overview' }, { label: 'Activity Logs' }]} subtitle="Everything that changed in this app (not iOS system logs)." />
      <Panel flush>
        <div className="flex flex-wrap items-center gap-2 border-b border-line/70 p-3">
          <div className="relative min-w-48 flex-1 sm:max-w-xs"><Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="field pl-8" placeholder="Filter…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="flex flex-wrap gap-1">{GROUPS.map(([v, l]) => <button key={v} onClick={() => setType(v)} className={`btn btn-sm ${type === v ? 'btn-primary' : ''}`}>{l}</button>)}</div>
        </div>
        {loading && !data ? <Loading /> : error ? <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div> : rows.length === 0 ? <Empty icon={<ScrollText />} title="No log entries" /> : (
          <TableWrap>
            <thead className="border-b border-line/70"><tr><th className="th">Time</th><th className="th">Event</th><th className="th">Message</th><th className="th" /></tr></thead>
            <tbody className="divide-y divide-line/50">
              {rows.map((a) => (
                <tr key={a.id} className="hover:bg-line/20">
                  <td className="td whitespace-nowrap text-xs text-mute">{fmtDateTime(a.ts)}</td>
                  <td className="td"><Badge className="font-mono">{a.type}</Badge></td>
                  <td className="td break-words">{a.message}</td>
                  <td className="td text-right">{a.source === 'demo' && <DemoTag />}</td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Panel>
    </>
  );
}

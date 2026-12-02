import { ExternalLink, CheckCircle2, XCircle, ShieldAlert, ListChecks } from 'lucide-react';
import type { Analysis, Execution } from '../../lib/types';
import { NODE_META, SUPPORT } from '../../lib/catalog';
import { fmtDateTime, fmtMs } from '../../lib/utils';
import { Badge, StatusBadge, SupportBadge } from '../ui';

export function ExecutionView({ ex }: { ex: Execution }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {ex.status === 'success' ? <CheckCircle2 size={16} className="text-good" /> : <XCircle size={16} className="text-bad" />}
        <StatusBadge status={ex.status} />
        <Badge tone="warn" title="Only AI and HTTP nodes can touch the network, and only when live execution is enabled">
          {ex.mode === 'demo' ? 'DEMO RUN' : ex.mode.includes('live-ai') && ex.mode.includes('live-http') ? 'DEMO + LIVE AI + HTTP' : ex.mode.includes('live-http') ? 'DEMO + LIVE HTTP' : 'DEMO + LIVE AI'}
        </Badge>
        <span className="text-mute">{fmtDateTime(ex.startedAt)} · {fmtMs(ex.durationMs)} · trigger: {ex.trigger}</span>
      </div>
      {ex.result && <p className="text-sm text-mute">{ex.result}</p>}
      {ex.error && <p className="rounded-md border border-bad/30 bg-bad/10 p-2.5 text-sm text-bad">{ex.error}</p>}
      {ex.steps.length > 0 && (
        <ol className="space-y-2">
          {ex.steps.map((s, i) => {
            const Icon = NODE_META[s.type]?.icon;
            return (
              <li key={s.nodeId + i} className="rounded-lg border border-line bg-raised/40 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-line text-[10px] font-semibold">{i + 1}</span>
                  {Icon && <Icon size={14} className="text-mute" />}
                  <span className="text-sm font-medium">{s.label}</span>
                  <StatusBadge status={s.status} />
                  <SupportBadge level={s.support} short />
                  <span className="ml-auto text-[11px] text-mute">{fmtMs(s.ms)}</span>
                </div>
                {s.output && <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-xs text-mute">{s.output}</pre>}
                {s.error && <div className="mt-2 text-xs text-bad">{s.error}</div>}
                {s.url && (
                  <a href={s.url} className="btn btn-sm mt-2 inline-flex"><ExternalLink size={13} /> Open Shortcut on iPhone</a>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

export function AnalysisPanel({ analysis }: { analysis: Analysis }) {
  const entries = Object.entries(analysis.counts);
  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><ShieldAlert size={15} className="text-warn" /> Feasibility check</div>
        <div className="flex flex-wrap gap-1.5">
          {entries.map(([k, v]) => (
            <Badge key={k} tone={SUPPORT[k as keyof typeof SUPPORT]?.tone}>{v} × {SUPPORT[k as keyof typeof SUPPORT]?.label ?? k}</Badge>
          ))}
        </div>
        {analysis.unsupported.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-bad">
            {analysis.unsupported.map((u) => <li key={u.id}>• {u.label}{u.reason ? `: ${u.reason}` : ''}</li>)}
          </ul>
        )}
      </div>
      <div>
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><ListChecks size={15} className="text-accent" /> How to deploy this on your iPhone</div>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-mute">
          {analysis.deployment.map((d, i) => <li key={i}>{d}</li>)}
        </ol>
        <p className="mt-3 text-xs text-mute">This app cannot install Shortcuts or create iOS automations for you; every step above is done by you on the device and iOS asks for confirmation.</p>
      </div>
    </div>
  );
}

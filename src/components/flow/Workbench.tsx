import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Save, ExternalLink } from 'lucide-react';
import { api } from '../../lib/api';
import type { Analysis, Execution, Shortcut, WFEdge, WFNode, WorkflowDraft, Workflow } from '../../lib/types';
import { NODE_META } from '../../lib/catalog';
import { useApp } from '../../context/app';
import { Badge, Field, Spinner, Tabs, SupportBadge, Empty } from '../ui';
import { WorkflowEditor } from './WorkflowEditor';
import { AnalysisPanel, ExecutionView } from './ExecutionView';

type Tab = 'canvas' | 'steps' | 'deploy' | 'result';

interface Props {
  initial: WorkflowDraft;
  workflowId?: string; // when editing an already-saved workflow
  analysis?: Analysis;
  /** if the draft came from the composer, show where it came from */
  originLabel?: string;
  onSaved?: (wf: Workflow) => void;
  showOpenInStudio?: boolean;
}

export function Workbench({ initial, workflowId, analysis: initialAnalysis, originLabel, onSaved, showOpenInStudio }: Props) {
  const { toast, settings } = useApp();
  const nav = useNavigate();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [status, setStatus] = useState<WorkflowDraft['status']>(initial.status);
  const [nodes, setNodes] = useState<WFNode[]>(initial.nodes);
  const [edges, setEdges] = useState<WFEdge[]>(initial.edges);
  const [savedId, setSavedId] = useState<string | undefined>(workflowId);
  const [dirty, setDirty] = useState(!workflowId);
  const [tab, setTab] = useState<Tab>('canvas');
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [liveAI, setLiveAI] = useState(!!settings?.liveAIInDemo);
  const [liveHttp, setLiveHttp] = useState(!!settings?.liveHttpInRuns);
  const [result, setResult] = useState<Execution | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | undefined>(initialAnalysis);
  const [shortcuts, setShortcuts] = useState<Shortcut[]>([]);

  useEffect(() => { api.get<Shortcut[]>('/shortcuts').then(setShortcuts).catch(() => {}); }, []);
  useEffect(() => {
    if (!dirty) return;
    const fn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', fn);
    return () => window.removeEventListener('beforeunload', fn);
  }, [dirty]);

  const onGraph = useCallback((n: WFNode[], e: WFEdge[]) => { setNodes(n); setEdges(e); setDirty(true); setResult(null); }, []);

  const body = useCallback(() => ({
    name: name.trim() || 'Untitled workflow', description, status, nodes, edges,
    generatedBy: initial.generatedBy, prompt: initial.prompt,
  }), [name, description, status, nodes, edges, initial.generatedBy, initial.prompt]);

  // Re-run the feasibility analysis when the deploy tab is opened after edits
  useEffect(() => {
    if (tab !== 'deploy') return;
    api.post<Analysis>('/ai/analyze', { workflow: body(), workflowId: savedId }).then(setAnalysis).catch(() => {});
  }, [tab, nodes, edges, savedId, body]);

  const save = async () => {
    setSaving(true);
    try {
      const wf = savedId ? await api.put<Workflow>(`/workflows/${savedId}`, body()) : await api.post<Workflow>('/workflows', body());
      setSavedId(wf.id);
      setDirty(false);
      toast(savedId ? 'Workflow updated' : 'Workflow saved');
      onSaved?.(wf);
      return wf;
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setSaving(false);
    }
  };

  const run = async () => {
    setRunning(true);
    try {
      // Run the current (possibly unsaved) graph so the test always matches what is on screen
      const ex = await api.post<Execution>('/workflows/draft/run', { workflow: body(), liveAI, liveHttp, workflowId: savedId });
      setResult(ex);
      setTab('result');
      if (ex.status === 'failed') toast('Test run failed: ' + ex.error, 'err');
    } catch (e: any) {
      toast(e.message, 'err');
    } finally {
      setRunning(false);
    }
  };

  const stepStatus = result ? Object.fromEntries(result.steps.map((s) => [s.nodeId, s.status])) : undefined;

  return (
    <div className="space-y-4">
      <div className="glass rounded-xl p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_160px]">
          <Field label="Workflow name"><input className="field" value={name} maxLength={100} onChange={(e) => { setName(e.target.value); setDirty(true); }} /></Field>
          <Field label="Description"><input className="field" value={description} maxLength={500} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} /></Field>
          <Field label="Status">
            <select className="field" value={status} onChange={(e) => { setStatus(e.target.value as any); setDirty(true); }}>
              <option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option>
            </select>
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {originLabel && <Badge tone="accent">{originLabel}</Badge>}
          {dirty ? <Badge tone="warn">Unsaved changes</Badge> : savedId && <Badge tone="good">Saved</Badge>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-mute" title="Calls your default AI provider for AI nodes. Other nodes stay simulated.">
              <input type="checkbox" checked={liveAI} onChange={(e) => setLiveAI(e.target.checked)} /> Live AI nodes
            </label>
            <label className="flex items-center gap-2 text-xs text-mute" title="Performs a real browser fetch for HTTP nodes. CORS may block the endpoint.">
              <input type="checkbox" checked={liveHttp} onChange={(e) => setLiveHttp(e.target.checked)} /> Live HTTP nodes
            </label>
            <button className="btn" onClick={run} disabled={running || nodes.length === 0}>{running ? <Spinner /> : <Play size={15} />} Test workflow</button>
            <button className="btn btn-primary" onClick={save} disabled={saving || nodes.length === 0}>{saving ? <Spinner /> : <Save size={15} />} {savedId ? 'Save changes' : 'Save workflow'}</button>
            {showOpenInStudio && savedId && <button className="btn" onClick={() => nav(`/workflows/${savedId}`)}><ExternalLink size={15} /> Open in Studio</button>}
          </div>
        </div>
      </div>

      <Tabs<Tab> value={tab} onChange={setTab} items={[
        { id: 'canvas', label: 'Visual builder' },
        { id: 'steps', label: `Action blocks (${nodes.length})` },
        { id: 'deploy', label: 'Feasibility & deployment' },
        { id: 'result', label: <span className="flex items-center gap-1.5">Test result {result && <span className={`h-1.5 w-1.5 rounded-full ${result.status === 'success' ? 'bg-good' : 'bg-bad'}`} />}</span> },
      ]} />

      {/* Keep the editor mounted (state lives in it) and just hide it on other tabs */}
      <div className={tab === 'canvas' ? '' : 'hidden'}>
        <WorkflowEditor initialNodes={initial.nodes} initialEdges={initial.edges} onChange={onGraph} stepStatus={stepStatus} shortcuts={shortcuts} />
      </div>
      {tab === 'steps' && (
        <div className="glass divide-y divide-line/60 rounded-xl">
          {nodes.length === 0 && <Empty title="No blocks yet">Add nodes in the visual builder.</Empty>}
          {nodes.map((n, i) => {
            const Icon = NODE_META[n.type].icon;
            return (
              <div key={n.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="grid h-6 w-6 place-items-center rounded-full bg-line text-xs font-semibold">{i + 1}</span>
                <Icon size={16} style={{ color: `rgb(${NODE_META[n.type].color})` }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{n.label}</div>
                  <div className="text-xs text-mute">{NODE_META[n.type].label}</div>
                </div>
                <SupportBadge level={n.support} />
              </div>
            );
          })}
        </div>
      )}
      {tab === 'deploy' && <div className="glass rounded-xl p-4">{analysis ? <AnalysisPanel analysis={analysis} /> : <div className="flex items-center gap-2 text-sm text-mute"><Spinner /> Analyzing…</div>}</div>}
      {tab === 'result' && (
        <div className="glass rounded-xl p-4">
          {result ? <ExecutionView ex={result} /> : <Empty title="No test run yet">Press <b>Test workflow</b>. Steps are simulated locally unless you enable <b>Live AI nodes</b> or <b>Live HTTP nodes</b> above.</Empty>}
        </div>
      )}
    </div>
  );
}

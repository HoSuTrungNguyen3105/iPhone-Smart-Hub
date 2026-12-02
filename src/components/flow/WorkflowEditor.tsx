import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow, Background, Controls, MiniMap, Handle, Position, addEdge, useNodesState, useEdgesState, MarkerType,
  type Node, type Edge, type Connection, type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Plus, Trash2, MousePointerClick, Info } from 'lucide-react';
import type { NodeType, WFEdge, WFNode, Shortcut } from '../../lib/types';
import { NODE_META, SUPPORT, TRIGGER_KINDS, classify, defaultConfig } from '../../lib/catalog';
import { cx } from '../../lib/utils';
import { Field, Menu, SupportBadge } from '../ui';

type CardData = { node: WFNode; status?: string };
type CardNode = Node<CardData, 'card'>;

const STATUS_RING: Record<string, string> = {
  simulated: 'rgb(var(--mute))',
  live: 'rgb(var(--accent))',
  'needs-device': 'rgb(var(--info))',
  skipped: 'rgb(var(--warn))',
  failed: 'rgb(var(--bad))',
};

function summary(n: WFNode): string {
  const c = n.config || {};
  switch (n.type) {
    case 'trigger': return c.event || c.schedule || TRIGGER_KINDS.find((t) => t.v === c.triggerKind)?.l || 'Manual';
    case 'condition': return c.expression || 'No expression';
    case 'ai': return c.prompt || 'No prompt';
    case 'shortcut': return c.shortcutName ? `Shortcut: ${c.shortcutName}` : 'No shortcut chosen';
    case 'http': return `${c.method || 'GET'} ${c.url || '(no url)'}`;
    case 'web': return c.url || '(no url)';
    case 'notification': return c.title || c.message || 'No message';
    case 'data': return `${c.operation || 'format'}${c.expression ? ': ' + c.expression : ''}`;
    case 'delay': return `Wait ${c.seconds ?? 0}s`;
    case 'output': return `To: ${c.destination || 'in-app'}`;
    case 'unsupported': return c.reason || 'Not possible on iOS web';
  }
}

const Card = memo(function Card({ data, selected }: NodeProps<CardNode>) {
  const n = data.node;
  const meta = NODE_META[n.type];
  const Icon = meta.icon;
  const color = `rgb(${meta.color})`;
  const ring = data.status ? STATUS_RING[data.status] : undefined;
  return (
    <div
      className={cx('w-[230px] overflow-hidden rounded-lg border bg-panel text-left shadow-lg transition', selected ? 'border-accent shadow-accent/10' : 'border-line')}
      style={ring ? { boxShadow: `0 0 0 2px ${ring}` } : undefined}
    >
      {n.type !== 'trigger' && <Handle type="target" position={Position.Left} />}
      <div className="flex items-center gap-2 border-b border-line/70 px-3 py-1.5" style={{ background: `rgb(${meta.color} / 0.10)` }}>
        <Icon size={13} style={{ color }} />
        <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color }}>{meta.label}</span>
        {data.status && <span className="ml-auto text-[10px] text-mute">{data.status}</span>}
      </div>
      <div className="space-y-1.5 px-3 py-2.5">
        <div className="truncate text-sm font-medium">{n.label || meta.label}</div>
        <div className="line-clamp-2 break-words text-xs text-mute">{summary(n)}</div>
        <SupportBadge level={n.support} short />
      </div>
      {n.type === 'condition' ? (
        <>
          <Handle type="source" id="true" position={Position.Right} style={{ top: '38%' }} />
          <Handle type="source" id="false" position={Position.Right} style={{ top: '78%' }} />
          <span className="absolute -right-0.5 top-[26%] translate-x-full pl-3 text-[9px] text-good">true</span>
          <span className="absolute -right-0.5 top-[66%] translate-x-full pl-3 text-[9px] text-bad">false</span>
        </>
      ) : (
        <Handle type="source" position={Position.Right} />
      )}
    </div>
  );
});
const nodeTypes = { card: Card };

const toRF = (n: WFNode): CardNode => ({ id: n.id, type: 'card', position: n.position, data: { node: { ...n, support: n.support ?? classify(n) } } });
const toRFEdge = (e: WFEdge): Edge => ({
  id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? undefined, label: e.label ?? (e.sourceHandle || undefined),
  markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 }, animated: false,
});
const fromRF = (nodes: CardNode[]): WFNode[] => nodes.map((n) => ({ ...n.data.node, position: { x: Math.round(n.position.x), y: Math.round(n.position.y) } }));
const fromRFEdge = (edges: Edge[]): WFEdge[] => edges.map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle ?? null, label: typeof e.label === 'string' ? e.label : undefined }));
const sig = (n: WFNode[], e: WFEdge[]) => JSON.stringify([n.map((x) => [x.id, x.type, x.label, x.config, x.position.x, x.position.y]), e.map((x) => [x.source, x.target, x.sourceHandle])]);

const newId = () => Math.random().toString(36).slice(2, 10);

export interface EditorProps {
  initialNodes: WFNode[];
  initialEdges: WFEdge[];
  onChange: (nodes: WFNode[], edges: WFEdge[]) => void;
  /** nodeId -> step status, to colour nodes after a test run */
  stepStatus?: Record<string, string>;
  shortcuts?: Shortcut[];
}

export function WorkflowEditor({ initialNodes, initialEdges, onChange, stepStatus, shortcuts = [] }: EditorProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<CardNode>(initialNodes.map(toRF));
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges.map(toRFEdge));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const last = useRef(sig(initialNodes, initialEdges));

  useEffect(() => {
    const wn = fromRF(nodes), we = fromRFEdge(edges);
    const s = sig(wn, we);
    if (s !== last.current) { last.current = s; onChange(wn, we); }
  }, [nodes, edges, onChange]);

  useEffect(() => {
    setNodes((ns) => ns.map((n) => (n.data.status === stepStatus?.[n.id] ? n : { ...n, data: { ...n.data, status: stepStatus?.[n.id] } })));
  }, [stepStatus, setNodes]);

  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    setEdges((es) => {
      if (es.some((e) => e.source === c.source && e.target === c.target && (e.sourceHandle ?? null) === (c.sourceHandle ?? null))) return es;
      return addEdge({ ...c, id: `e_${c.source}_${c.target}_${c.sourceHandle || 'x'}_${newId()}`, label: c.sourceHandle || undefined, markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 } }, es);
    });
  }, [setEdges]);

  const addNode = (type: NodeType) => {
    const maxX = nodes.reduce((m, n) => Math.max(m, n.position.x), 0);
    const cfg = defaultConfig(type);
    const node: WFNode = { id: newId(), type, label: NODE_META[type].label, config: cfg, position: { x: nodes.length ? maxX + 290 : 40, y: 60 + (nodes.length % 3) * 40 } };
    node.support = classify(node);
    setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), { ...toRF(node), selected: true }]);
    setSelectedId(node.id);
  };

  const removeNode = (id: string) => {
    setNodes((ns) => ns.filter((n) => n.id !== id));
    setEdges((es) => es.filter((e) => e.source !== id && e.target !== id));
    setSelectedId(null);
  };

  const patchNode = (id: string, patch: Partial<WFNode>) => {
    setNodes((ns) => ns.map((n) => {
      if (n.id !== id) return n;
      const next = { ...n.data.node, ...patch };
      next.support = classify(next);
      return { ...n, data: { ...n.data, node: next } };
    }));
  };

  const selected = useMemo(() => nodes.find((n) => n.id === selectedId)?.data.node ?? null, [nodes, selectedId]);
  const [mini, setMini] = useState(false);
  useEffect(() => { setMini(matchMedia('(min-width: 1024px)').matches); }, []);

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="glass relative h-[58dvh] min-h-[380px] overflow-hidden rounded-xl lg:h-[620px]">
        <div className="absolute left-3 top-3 z-10 flex gap-2">
          <Menu
            trigger={<span className="flex items-center gap-1.5 text-xs font-medium"><Plus size={14} /> Add node</span>}
            items={(Object.keys(NODE_META) as NodeType[]).map((t) => ({ label: NODE_META[t].label, icon: (() => { const I = NODE_META[t].icon; return <I size={14} style={{ color: `rgb(${NODE_META[t].color})` }} />; })(), onClick: () => addNode(t) }))}
          />
        </div>
        {nodes.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center text-center text-sm text-mute">
            <div><MousePointerClick className="mx-auto mb-2" />Use <b>Add node</b> to start building.</div>
          </div>
        )}
        <ReactFlow
          nodes={nodes} edges={edges} nodeTypes={nodeTypes}
          onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect}
          onNodeClick={(_, n) => setSelectedId(n.id)} onPaneClick={() => setSelectedId(null)}
          onSelectionChange={({ nodes: s }) => s.length === 1 && setSelectedId(s[0].id)}
          fitView fitViewOptions={{ padding: 0.2, maxZoom: 1 }} minZoom={0.2} maxZoom={1.6}
          deleteKeyCode={['Backspace', 'Delete']} proOptions={{ hideAttribution: false }} colorMode="system"
        >
          <Background gap={22} size={1} color="rgb(var(--line))" />
          <Controls showInteractive={false} />
          {mini && <MiniMap pannable zoomable className="!rounded-lg !border !border-line" maskColor="rgb(var(--bg) / 0.7)" nodeColor="rgb(var(--mute) / 0.6)" />}
        </ReactFlow>
      </div>

      <aside className="glass rounded-xl p-4 lg:max-h-[620px] lg:overflow-y-auto" aria-label="Node settings">
        {selected ? (
          <Inspector key={selected.id} node={selected} shortcuts={shortcuts} onPatch={(p) => patchNode(selected.id, p)} onDelete={() => removeNode(selected.id)} />
        ) : (
          <div className="py-6 text-center text-sm text-mute">
            <Info className="mx-auto mb-2" size={18} />
            Select a node to edit its settings.
            <div className="mt-3 text-xs">Drag from a node's right dot to another node's left dot to connect them. Select a node or edge and press <span className="kbd">Del</span> to remove.</div>
          </div>
        )}
      </aside>
    </div>
  );
}

function Inspector({ node, onPatch, onDelete, shortcuts }: { node: WFNode; onPatch: (p: Partial<WFNode>) => void; onDelete: () => void; shortcuts: Shortcut[] }) {
  const c = node.config || {};
  const set = (k: string, v: unknown) => onPatch({ config: { ...c, [k]: v } });
  const meta = NODE_META[node.type];
  return (
    <div className="space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: `rgb(${meta.color})` }}>{meta.label}</div>
          <div className="text-xs text-mute">{meta.blurb}</div>
        </div>
        <button className="btn btn-danger btn-sm" onClick={onDelete} aria-label="Delete node"><Trash2 size={13} /> Delete</button>
      </div>
      <div className="rounded-md border border-line bg-raised/40 p-2.5 text-xs">
        <SupportBadge level={node.support} />
        <div className="mt-1.5 text-mute">{node.support ? SUPPORT[node.support].hint : ''}</div>
      </div>
      <Field label="Label"><input className="field" value={node.label} maxLength={80} onChange={(e) => onPatch({ label: e.target.value })} /></Field>

      {node.type === 'trigger' && (<>
        <Field label="Trigger kind">
          <select className="field" value={c.triggerKind || 'manual'} onChange={(e) => set('triggerKind', e.target.value)}>{TRIGGER_KINDS.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
        </Field>
        {c.triggerKind === 'schedule' && <Field label="Schedule" hint="e.g. every day 07:00. Runs only while a dashboard tab is open; use a Shortcuts automation for unattended runs."><input className="field" value={c.schedule || ''} onChange={(e) => set('schedule', e.target.value)} /></Field>}
        {c.triggerKind === 'device-event' && <Field label="iOS event" hint="Configured in the Shortcuts app > Automation (e.g. Battery Level)."><input className="field" value={c.event || ''} onChange={(e) => set('event', e.target.value)} /></Field>}
      </>)}
      {node.type === 'condition' && (<>
        <Field label="Expression" hint="Documentation only; test runs use the demo outcome below."><input className="field" value={c.expression || ''} onChange={(e) => set('expression', e.target.value)} /></Field>
        <Field label="Demo outcome" hint="Which branch the demo run follows."><select className="field" value={c.demoOutcome || 'true'} onChange={(e) => set('demoOutcome', e.target.value)}><option value="true">true</option><option value="false">false</option></select></Field>
      </>)}
      {node.type === 'ai' && <Field label="Prompt"><textarea className="field min-h-28" value={c.prompt || ''} onChange={(e) => set('prompt', e.target.value)} /></Field>}
      {node.type === 'shortcut' && (<>
        <Field label="Shortcut name" hint="Must match the name of a Shortcut installed on the iPhone."><input className="field" list="shortcut-names" value={c.shortcutName || ''} onChange={(e) => set('shortcutName', e.target.value)} /></Field>
        <datalist id="shortcut-names">{shortcuts.map((s) => <option key={s.id} value={s.name} />)}</datalist>
        <Field label="Text input (optional)"><input className="field" value={c.input || ''} onChange={(e) => set('input', e.target.value)} /></Field>
      </>)}
      {node.type === 'http' && (<>
        <Field label="Method"><select className="field" value={c.method || 'GET'} onChange={(e) => set('method', e.target.value)}>{['GET', 'POST', 'PUT', 'DELETE'].map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="URL" hint="Simulated unless Live HTTP nodes is enabled; CORS may block the request."><input className="field" value={c.url || ''} onChange={(e) => set('url', e.target.value)} placeholder="https://…" /></Field>
        <Field label="Body"><textarea className="field min-h-20 font-mono text-xs" value={c.body || ''} onChange={(e) => set('body', e.target.value)} /></Field>
      </>)}
      {node.type === 'web' && <Field label="URL"><input className="field" value={c.url || ''} onChange={(e) => set('url', e.target.value)} placeholder="https://…" /></Field>}
      {node.type === 'notification' && (<>
        <Field label="Title"><input className="field" value={c.title || ''} onChange={(e) => set('title', e.target.value)} /></Field>
        <Field label="Message"><textarea className="field min-h-20" value={c.message || ''} onChange={(e) => set('message', e.target.value)} /></Field>
        <Field label="Channel" hint="Real iOS push needs a Shortcut (Show Notification) or a push service.">
          <select className="field" value={c.channel || 'shortcut'} onChange={(e) => set('channel', e.target.value)}><option value="shortcut">Via Apple Shortcut</option><option value="in-app">In-app only</option></select>
        </Field>
      </>)}
      {node.type === 'data' && (<>
        <Field label="Operation"><select className="field" value={c.operation || 'format'} onChange={(e) => set('operation', e.target.value)}>{['extract', 'format', 'merge', 'filter'].map((m) => <option key={m}>{m}</option>)}</select></Field>
        <Field label="Expression"><input className="field" value={c.expression || ''} onChange={(e) => set('expression', e.target.value)} /></Field>
      </>)}
      {node.type === 'delay' && <Field label="Seconds"><input type="number" min={0} max={86400} className="field" value={c.seconds ?? 0} onChange={(e) => set('seconds', Number(e.target.value))} /></Field>}
      {node.type === 'output' && <Field label="Destination"><select className="field" value={c.destination || 'in-app'} onChange={(e) => set('destination', e.target.value)}><option value="in-app">In-app</option><option value="clipboard">Clipboard (needs permission)</option><option value="share">Share sheet</option></select></Field>}
      {node.type === 'unsupported' && (<>
        <Field label="Why it is unsupported"><textarea className="field min-h-20" value={c.reason || ''} onChange={(e) => set('reason', e.target.value)} /></Field>
        <Field label="Suggested alternative"><textarea className="field min-h-20" value={c.alternative || ''} onChange={(e) => set('alternative', e.target.value)} /></Field>
      </>)}
      {node.note && <div className="rounded-md border border-info/30 bg-info/10 p-2.5 text-xs text-info">{node.note}</div>}
    </div>
  );
}

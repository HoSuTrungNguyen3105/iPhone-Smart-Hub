import type { Execution, WFNode, Workflow } from './types';
import { complete } from './ai/client';
import type { ProviderRuntime } from './ai/providerCatalog';
import { uid } from './utils';

const MAX_STEPS = 100;

interface Ctx { input: any; last: any }

function ctxText(ctx: Ctx) {
  return typeof ctx.last === 'string' ? ctx.last : JSON.stringify(ctx.last ?? ctx.input ?? '');
}

function withTimeout(ms: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return { signal: ctrl.signal, done: () => clearTimeout(timer) };
}

async function runNode(node: WFNode, ctx: Ctx, opts: { runtime: ProviderRuntime | null; liveHttp: boolean; onAiUse?: () => void }) {
  const c = node.config || {};
  switch (node.type) {
    case 'trigger':
      return { status: 'simulated', output: `Trigger (${c.triggerKind || 'manual'}) fired with input: ${JSON.stringify(ctx.input ?? null)}`, value: ctx.input ?? '' };
    case 'condition': {
      const outcome = String(c.demoOutcome ?? 'true') === 'false' ? 'false' : 'true';
      return { status: 'simulated', output: `Condition "${c.expression || node.label}" -> ${outcome} (demo outcome chosen in the node settings, not evaluated)`, branch: outcome, value: ctx.last };
    }
    case 'ai': {
      if (opts.runtime) {
        const prompt = `${c.prompt || node.label}\n\nInput:\n${ctxText(ctx).slice(0, 4000)}`;
        const text = await complete(opts.runtime, { messages: [{ role: 'user', content: prompt }], maxTokens: 700, timeoutMs: 45000 });
        opts.onAiUse?.();
        return { status: 'live', output: text, value: text };
      }
      return { status: 'simulated', output: `[DEMO] Would send to the AI provider: "${(c.prompt || '').slice(0, 160)}"`, value: '[demo AI output]' };
    }
    case 'shortcut': {
      const name = c.shortcutName || node.label;
      const input = c.input ? `&input=text&text=${encodeURIComponent(String(c.input))}` : '';
      const url = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}${input}`;
      return { status: 'needs-device', output: `Open on the iPhone to run "${name}": ${url}`, url, value: ctx.last };
    }
    case 'http': {
      if (!opts.liveHttp) return { status: 'simulated', output: `[DEMO] Would ${c.method || 'GET'} ${c.url || '(no url set)'} - live HTTP is off`, value: '[demo http response]' };
      if (!c.url) throw new Error('HTTP node has no URL');
      const t = withTimeout(30000);
      try {
        const res = await fetch(c.url, {
          method: c.method || 'GET',
          headers: c.body ? { 'content-type': 'application/json' } : undefined,
          body: c.body && (c.method || 'GET') !== 'GET' ? c.body : undefined,
          signal: t.signal,
          credentials: 'omit',
        });
        const text = await res.text();
        const out = `HTTP ${res.status} ${res.statusText}\n${text.slice(0, 3000)}`;
        if (!res.ok) throw new Error(out);
        return { status: 'live', output: out, value: text };
      } catch (e: any) {
        if (e?.name === 'AbortError') throw new Error('HTTP request timed out after 30s');
        if (e?.name === 'TypeError') throw new Error('HTTP/CORS error: the endpoint may not allow browser requests.');
        throw e;
      } finally {
        t.done();
      }
    }
    case 'web':
      return { status: 'simulated', output: `Would open ${c.url || '(no url set)'} in the browser`, value: ctx.last };
    case 'notification':
      return { status: 'simulated', output: `[DEMO] Notification "${c.title || ''}": ${c.message || ''} (channel: ${c.channel || 'shortcut'})`, value: ctx.last };
    case 'data':
      return { status: 'simulated', output: `[DEMO] Data step "${c.operation || 'format'}" ${c.expression ? `with "${c.expression}"` : ''}`, value: ctx.last };
    case 'delay':
      return { status: 'simulated', output: `Would wait ${Number(c.seconds) || 0}s (not actually waited in demo mode)`, value: ctx.last };
    case 'output':
      return { status: 'simulated', output: `Result delivered to: ${c.destination || 'in-app'}`, value: ctx.last };
    case 'unsupported':
      return { status: 'skipped', output: `Skipped: ${c.reason || 'unsupported on iOS web'}${c.alternative ? ` | Alternative: ${c.alternative}` : ''}`, value: ctx.last };
    default:
      return { status: 'skipped', output: `Unknown node type "${(node as any).type}"`, value: ctx.last };
  }
}

export interface ExecuteOptions {
  input?: any;
  runtime?: ProviderRuntime | null;
  trigger?: string;
  liveHttp?: boolean;
  onAiUse?: () => void;
}

export async function executeWorkflow(wf: Pick<Workflow, 'id' | 'name' | 'nodes' | 'edges'>, opts: ExecuteOptions = {}): Promise<Execution> {
  const started = Date.now();
  const runtime = opts.runtime ?? null;
  const liveHttp = !!opts.liveHttp;
  const steps: Execution['steps'] = [];
  const nodes = new Map(wf.nodes.map((n) => [n.id, n]));
  const out = new Map<string, Workflow['edges']>();
  for (const e of wf.edges) {
    if (!out.has(e.source)) out.set(e.source, []);
    out.get(e.source)!.push(e);
  }
  const hasIncoming = new Set(wf.edges.map((e) => e.target));
  let queue = wf.nodes.filter((n) => n.type === 'trigger').map((n) => n.id);
  if (queue.length === 0) queue = wf.nodes.filter((n) => !hasIncoming.has(n.id)).map((n) => n.id);

  const ctx: Ctx = { input: opts.input ?? null, last: opts.input ?? null };
  const visited = new Set<string>();
  let failed: string | null = null;

  while (queue.length && !failed && steps.length < MAX_STEPS) {
    const id = queue.shift()!;
    if (visited.has(id)) continue;
    visited.add(id);
    const node = nodes.get(id);
    if (!node) continue;
    const t0 = Date.now();
    try {
      const r = await runNode(node, ctx, { runtime, liveHttp, onAiUse: opts.onAiUse });
      ctx.last = (r as any).value ?? ctx.last;
      steps.push({
        nodeId: id, label: node.label, type: node.type, support: node.support,
        status: r.status as any, output: r.output, url: (r as any).url, ms: Date.now() - t0,
      });
      let next = out.get(id) || [];
      if (node.type === 'condition') next = next.filter((e) => !e.sourceHandle || e.sourceHandle === (r as any).branch);
      queue.push(...next.map((e) => e.target));
    } catch (e: any) {
      failed = e?.message || 'Unknown error';
      steps.push({ nodeId: id, label: node.label, type: node.type, support: node.support, status: 'failed', output: '', error: failed ?? 'Unknown error', ms: Date.now() - t0 });
    }
  }

  const durationMs = Date.now() - started;
  return {
    id: uid(),
    workflowId: wf.id,
    workflowName: wf.name,
    startedAt: new Date(started).toISOString(),
    durationMs,
    status: failed ? 'failed' : 'success',
    mode: runtime || liveHttp ? `demo${runtime ? '+live-ai' : ''}${liveHttp ? '+live-http' : ''}` : 'demo',
    trigger: opts.trigger || 'manual-test',
    steps,
    error: failed || '',
    result: failed ? '' : `Run finished: ${steps.filter((s) => s.status === 'simulated').length} simulated, ${steps.filter((s) => s.status === 'live').length} live, ${steps.filter((s) => s.status === 'needs-device').length} need the iPhone, ${steps.filter((s) => s.status === 'skipped').length} skipped.`,
    source: 'user',
  };
}

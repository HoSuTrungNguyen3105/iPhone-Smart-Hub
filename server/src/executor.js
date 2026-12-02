import { complete } from './ai/providers.js';
import { uid } from './crypto.js';

/**
 * DEMO executor. It walks the workflow graph and records what each step WOULD do.
 *   status per step:
 *     simulated   - nothing external was touched
 *     live        - a real call was made (AI node, only when liveAI=true and a provider is ready)
 *     needs-device- an Apple Shortcut step: a shortcuts:// URL is produced, but only the iPhone can run it
 *     skipped     - unsupported step
 *     failed      - error
 * HTTP/notification/shortcut/data steps are never executed server side in Phase 1.
 */
const MAX_STEPS = 100;

function ctxText(ctx) {
  return typeof ctx.last === 'string' ? ctx.last : JSON.stringify(ctx.last ?? ctx.input ?? '');
}

async function runNode(node, ctx, opts) {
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
        opts.onAiUse?.(true);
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
    case 'http':
      return { status: 'simulated', output: `[DEMO] Would ${c.method || 'GET'} ${c.url || '(no url set)'} - not sent in Phase 1`, value: '[demo http response]' };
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
      return { status: 'skipped', output: `Unknown node type "${node.type}"`, value: ctx.last };
  }
}

export async function executeWorkflow(wf, { input = null, runtime = null, trigger = 'manual-test', onAiUse } = {}) {
  const started = Date.now();
  const steps = [];
  const nodes = new Map(wf.nodes.map((n) => [n.id, n]));
  const out = new Map();
  for (const e of wf.edges) {
    if (!out.has(e.source)) out.set(e.source, []);
    out.get(e.source).push(e);
  }
  const hasIncoming = new Set(wf.edges.map((e) => e.target));
  let queue = wf.nodes.filter((n) => n.type === 'trigger').map((n) => n.id);
  if (queue.length === 0) queue = wf.nodes.filter((n) => !hasIncoming.has(n.id)).map((n) => n.id);

  const ctx = { input, last: input };
  const visited = new Set();
  let failed = null;

  while (queue.length && !failed && steps.length < MAX_STEPS) {
    const id = queue.shift();
    if (visited.has(id)) continue;
    visited.add(id);
    const node = nodes.get(id);
    if (!node) continue;
    const t0 = Date.now();
    try {
      const r = await runNode(node, ctx, { runtime, onAiUse });
      ctx.last = r.value ?? ctx.last;
      steps.push({ nodeId: id, label: node.label, type: node.type, support: node.support, status: r.status, output: r.output, url: r.url, ms: Date.now() - t0 });
      let next = out.get(id) || [];
      if (node.type === 'condition') next = next.filter((e) => !e.sourceHandle || e.sourceHandle === r.branch);
      queue.push(...next.map((e) => e.target));
    } catch (e) {
      failed = e.message || 'Unknown error';
      steps.push({ nodeId: id, label: node.label, type: node.type, support: node.support, status: 'failed', output: '', error: failed, ms: Date.now() - t0 });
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
    mode: runtime ? 'demo+live-ai' : 'demo',
    trigger,
    steps,
    error: failed || '',
    result: failed ? '' : `Demo run finished: ${steps.filter((s) => s.status === 'simulated').length} simulated, ${steps.filter((s) => s.status === 'live').length} live, ${steps.filter((s) => s.status === 'needs-device').length} need the iPhone, ${steps.filter((s) => s.status === 'skipped').length} skipped.`,
    source: 'user',
  };
}

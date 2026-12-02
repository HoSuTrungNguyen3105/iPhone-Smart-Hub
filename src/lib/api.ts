import { createProfile, db, isUnlocked, setUnlocked, verifyPasscode } from './db';
import { classify } from './catalog';
import { generateWorkflow, generateShortcut, generateShortcutActions, analyze } from './ai/planner';
import { aiComplete, complete, pickRuntime, providerViews } from './ai/client';
import { PROVIDER_CATALOG, defaultProviderDoc, runtimeFromDoc } from './ai/providerCatalog';
import { executeWorkflow } from './executor';
import { randomToken, uid } from './utils';
import type {
  Activity, Conversation, ConversationSummary, DayPoint, Execution, Meta, Note, Provider, Settings, Shortcut,
  Task, TriggerRule, Workflow, WorkflowDraft,
} from './types';

/**
 * Local API shim.
 *
 * The Phase 1 UI was written against a REST API. This module keeps the same
 * contract but answers from localStorage. No request leaves the browser.
 * The only network calls in the whole app are the AI provider calls the user
 * explicitly configures in AI Integrations.
 */

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

const now = () => new Date().toISOString();
const fail = (status: number, message: string): never => {
  throw new ApiError(status, message);
};

function appBase(): string {
  const p = location.pathname.replace(/[^/]*$/, '');
  return `${location.origin}${p || '/'}`;
}
export function triggerUrl(workflowId = '<WORKFLOW_ID>'): string {
  return `${appBase()}?run=${encodeURIComponent(workflowId)}&token=${encodeURIComponent(db.meta.runToken)}`;
}

/* ------------------------------ validation ----------------------------- */

function cleanShortcut(body: any) {
  if (!body || typeof body !== 'object') fail(400, 'Invalid shortcut');
  const name = String(body.name || '').trim();
  if (!name) fail(400, 'Name is required');
  if (name.length > 80) fail(400, 'Name is too long');
  return {
    name,
    category: String(body.category || 'General').trim().slice(0, 40) || 'General',
    description: String(body.description || '').slice(0, 300),
    status: body.status === 'inactive' ? 'inactive' as const : 'active' as const,
    favorite: !!body.favorite,
    inputTemplate: String(body.inputTemplate || '').slice(0, 1000),
    hotkey: String(body.hotkey || '').trim().slice(0, 40),
  };
}

function cleanWorkflow(body: any): WorkflowDraft {
  if (!body || typeof body !== 'object') fail(400, 'Invalid workflow');
  const name = String(body.name || '').trim();
  if (!name) fail(400, 'Workflow name is required');
  if (name.length > 100) fail(400, 'Workflow name is too long');
  const nodes = Array.isArray(body.nodes) ? body.nodes : [];
  if (nodes.length > 60) fail(400, 'Too many nodes');
  const ids = new Set<string>();
  const cleanNodes = nodes.map((n: any, i: number) => {
    if (!n || typeof n !== 'object') fail(400, `Node ${i + 1} is invalid`);
    const id = String(n.id || '').slice(0, 60);
    if (!id) fail(400, `Node ${i + 1} has no id`);
    if (ids.has(id)) fail(400, `Duplicate node id "${id}"`);
    ids.add(id);
    const type = String(n.type || '');
    if (!['trigger', 'condition', 'ai', 'shortcut', 'http', 'web', 'notification', 'data', 'delay', 'output', 'unsupported'].includes(type)) {
      fail(400, `Unknown node type "${type}"`);
    }
    const node = {
      id,
      type: type as WorkflowDraft['nodes'][number]['type'],
      label: String(n.label || '').slice(0, 80),
      config: n.config && typeof n.config === 'object' && !Array.isArray(n.config) ? n.config : {},
      note: String(n.note || '').slice(0, 400),
      position: {
        x: Number.isFinite(Number(n.position?.x)) ? Number(n.position.x) : 0,
        y: Number.isFinite(Number(n.position?.y)) ? Number(n.position.y) : 0,
      },
    };
    return { ...node, support: classify(node) };
  });
  const edges = (Array.isArray(body.edges) ? body.edges : [])
    .slice(0, 120)
    .filter((e: any) => e && ids.has(String(e.source)) && ids.has(String(e.target)))
    .map((e: any, i: number) => ({
      id: String(e.id || `e_${i}`).slice(0, 160),
      source: String(e.source),
      target: String(e.target),
      sourceHandle: e.sourceHandle === 'true' || e.sourceHandle === 'false' ? e.sourceHandle : null,
      label: typeof e.label === 'string' ? e.label.slice(0, 40) : undefined,
    }));
  return {
    name,
    description: String(body.description || '').slice(0, 500),
    status: ['draft', 'active', 'archived'].includes(body.status) ? body.status : 'draft',
    nodes: cleanNodes,
    edges,
    generatedBy: typeof body.generatedBy === 'string' ? body.generatedBy.slice(0, 100) : undefined,
    prompt: typeof body.prompt === 'string' ? body.prompt.slice(0, 2000) : undefined,
  };
}

/* ------------------------------- analytics ------------------------------ */

const dayFormatter = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });

function buildAnalytics(range: number) {
  const data = db.data;
  const tz = data.settings.timezone || 'UTC';
  const key = dayFormatter(tz);
  const days: DayPoint[] = [];
  const idx = new Map<string, number>();
  for (let i = range - 1; i >= 0; i--) {
    const k = key.format(new Date(Date.now() - i * 86400000));
    if (!idx.has(k)) {
      idx.set(k, days.length);
      days.push({ date: k, aiRequests: 0, execSuccess: 0, execFailed: 0, shortcutRuns: 0, tasksCompleted: 0 });
    }
  }
  const since = Date.now() - range * 86400000;
  const demo = { aiRequests: 0, executions: 0, shortcutRuns: 0, tasksCompleted: 0 };

  for (const u of data.usage) {
    const i = idx.get(key.format(new Date(u.ts)));
    if (i !== undefined && new Date(u.ts).getTime() >= since) {
      days[i].aiRequests++;
      if (u.source === 'demo') demo.aiRequests++;
    }
  }
  for (const e of data.executions) {
    const i = idx.get(key.format(new Date(e.startedAt)));
    if (i !== undefined) {
      days[i][e.status === 'failed' ? 'execFailed' : 'execSuccess']++;
      if (e.source === 'demo') demo.executions++;
    }
  }
  const usage = new Map<string, number>();
  for (const a of data.activities) {
    if (a.type !== 'shortcut.run') continue;
    const i = idx.get(key.format(new Date(a.ts)));
    if (i === undefined) continue;
    days[i].shortcutRuns++;
    const name = a.meta?.name || 'Unknown';
    usage.set(name, (usage.get(name) || 0) + 1);
    if (a.source === 'demo') demo.shortcutRuns++;
  }
  for (const t of data.tasks) {
    if (t.status !== 'done' || !t.completedAt) continue;
    const i = idx.get(key.format(new Date(t.completedAt)));
    if (i === undefined) continue;
    days[i].tasksCompleted++;
    if (t.source === 'demo') demo.tasksCompleted++;
  }
  const shortcutUsage = [...usage.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8);
  return {
    range,
    timezone: tz,
    days,
    shortcutUsage,
    demo,
    hasDemo: Object.values(demo).some((n) => n > 0),
  };
}

function buildDashboard() {
  const data = db.data;
  const t = Date.now();
  const inWin = (iso: string, from: number, to: number) => {
    const v = new Date(iso).getTime();
    return v >= from && v < to;
  };
  const w30: [number, number] = [t - 30 * 86400000, t + 1];
  const p30: [number, number] = [t - 60 * 86400000, t - 30 * 86400000];
  const ai30 = data.usage.filter((u) => inWin(u.ts, ...w30));
  const aiPrev = data.usage.filter((u) => inWin(u.ts, ...p30));
  const ok30 = data.executions.filter((e) => e.status === 'success' && inWin(e.startedAt, ...w30));
  const okPrev = data.executions.filter((e) => e.status === 'success' && inWin(e.startedAt, ...p30));
  const done30 = data.tasks.filter((x) => x.status === 'done' && x.completedAt && inWin(x.completedAt, ...w30));
  const donePrev = data.tasks.filter((x) => x.status === 'done' && x.completedAt && inWin(x.completedAt, ...p30));
  const delta = (a: number, b: number) => (b === 0 ? null : Math.round(((a - b) / b) * 100));
  const activeWf = data.workflows.filter((w) => w.status === 'active');
  const analytics = buildAnalytics(14);
  const spark = (k: keyof DayPoint) => analytics.days.map((d) => Number(d[k]));
  const demoOf = (arr: { source: string }[]) => arr.filter((x) => x.source === 'demo').length;
  const providers = providerViews();

  return {
    stats: {
      shortcuts: { value: data.shortcuts.length, demo: demoOf(data.shortcuts), delta: null },
      workflows: { value: activeWf.length, total: data.workflows.length, demo: demoOf(activeWf), delta: null },
      aiRequests: { value: ai30.length, demo: demoOf(ai30), delta: delta(ai30.length, aiPrev.length), spark: spark('aiRequests') },
      tasksCompleted: { value: done30.length, demo: demoOf(done30), delta: delta(done30.length, donePrev.length), spark: spark('tasksCompleted') },
    },
    recentActivities: [...data.activities].sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 8),
    favoriteShortcuts: data.shortcuts.filter((s) => s.favorite).slice(0, 6),
    recentWorkflows: [...data.workflows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5).map(({ nodes, edges, ...w }) => ({ ...w, nodeCount: nodes.length })),
    recentConversations: [...data.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4).map(({ messages, ...c }) => ({ ...c, preview: messages.at(-1)?.content?.slice(0, 100) || '' })),
    aiUsage: {
      providers: providers.filter((p) => p.enabled || p.hasKey).map((p) => ({ id: p.id, name: p.name, status: p.status, isDefault: p.isDefault, model: p.model })),
      defaultProvider: data.settings.defaultProvider || null,
      requests30d: ai30.length,
      failed30d: ai30.filter((u) => u.ok === false).length,
    },
    analytics14: analytics.days,
  };
}

/* -------------------------------- helpers ------------------------------- */

const CHAT_SYSTEM = `You are the AI Assistant inside "iPhone Smart Hub", a client-only admin dashboard for people who automate their iPhone.
Be concise and practical; reply in the user's language.
Be honest about iOS limits: a website/PWA cannot read the battery continuously, toggle Wi-Fi, read notifications, run in the background, control other apps or install Shortcuts without confirmation. This build has no server, so device events must come from an iOS Shortcuts Personal Automation that opens the app's trigger URL. If the user wants to turn an idea into an automation, tell them to press "Create workflow" in the chat toolbar or open AI Action Composer.`;

function providerDoc(id: string) {
  const data = db.data;
  const entry = PROVIDER_CATALOG.find((p) => p.id === id);
  if (!entry) fail(404, 'Provider not found');
  if (!data.providers[id]) data.providers[id] = defaultProviderDoc(entry!);
  return { entry: entry!, doc: data.providers[id] };
}

/* ------------------------------- dispatch ------------------------------- */

async function handle(method: string, url: string, body: any): Promise<any> {
  const u = new URL(url, location.origin);
  const path = u.pathname.replace(/\/+$/, '') || '/';
  const q = u.searchParams;
  const data = db.data;
  const m = method.toUpperCase();

  /* -------------------------------- auth -------------------------------- */
  if (path === '/auth/login' && m === 'POST') {
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const profile = data.profile;
    if (!profile) {
      const p = await createProfile(email || 'local@iphone-smart-hub', password);
      db.log('auth.setup', 'Created the local workspace');
      return { email: p.email };
    }
    if (profile.passcodeHash) {
      if (!(await verifyPasscode(password))) fail(401, 'Wrong passcode');
    }
    if (email && email !== profile.email.toLowerCase()) fail(401, 'Unknown local account');
    setUnlocked(true);
    db.log('auth.login', 'Unlocked the local workspace');
    return { email: profile.email };
  }
  if (path === '/auth/logout' && m === 'POST') {
    setUnlocked(false);
    return { ok: true };
  }
  if (path === '/auth/me' && m === 'GET') {
    if (!data.profile || !isUnlocked()) fail(401, 'Not unlocked');
    return { email: data.profile!.email };
  }

  if (path === '/health' && m === 'GET') return { ok: true, storage: 'browser', mode: 'client-only', time: now() };

  /* -------------------------------- meta -------------------------------- */
  if (path === '/meta' && m === 'GET') {
    const counts: Record<string, number> = {};
    for (const c of ['shortcuts', 'workflows', 'executions', 'activities', 'usage', 'conversations', 'triggers', 'notes', 'tasks'] as const) {
      counts[c] = (data[c] as { source?: string }[]).filter((d) => d.source === 'demo').length;
    }
    return {
      storage: 'browser',
      mode: 'client-only',
      nodeTypes: ['trigger', 'condition', 'ai', 'shortcut', 'http', 'web', 'notification', 'data', 'delay', 'output', 'unsupported'],
      supportLabels: {
        web: 'Web Supported', shortcuts: 'Apple Shortcuts Required', api: 'API Required',
        permission: 'User Permission Required', unsupported: 'Unsupported',
      },
      demo: counts,
      hasDemo: Object.values(counts).some((n) => n > 0),
      publicUrl: appBase().replace(/\/$/, ''),
    } satisfies Meta;
  }

  /* ------------------------------ settings ------------------------------ */
  if (path === '/settings' && m === 'GET') return data.settings;
  if (path === '/settings' && m === 'PUT') {
    const patch: Partial<Settings> = {};
    if (body?.theme && ['dark', 'light', 'system'].includes(body.theme)) patch.theme = body.theme;
    if (body?.timezone) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: body.timezone });
      } catch {
        fail(400, 'Unknown timezone');
      }
      patch.timezone = body.timezone;
    }
    if (body?.defaultProvider !== undefined) {
      if (body.defaultProvider && !PROVIDER_CATALOG.some((p) => p.id === body.defaultProvider)) fail(400, 'Unknown provider');
      patch.defaultProvider = body.defaultProvider;
    }
    if (typeof body?.liveAIInDemo === 'boolean') patch.liveAIInDemo = body.liveAIInDemo;
    if (typeof body?.liveHttpInRuns === 'boolean') patch.liveHttpInRuns = body.liveHttpInRuns;
    if (typeof body?.browserNotifications === 'boolean') patch.browserNotifications = body.browserNotifications;
    if (typeof body?.displayName === 'string' && body.displayName.trim()) patch.displayName = body.displayName.trim().slice(0, 40);
    const next = db.patchSettings(patch);
    db.log('settings.update', 'Settings updated', { keys: Object.keys(patch) });
    return next;
  }
  if (path === '/settings/hook' && m === 'GET') {
    return { token: data.meta.runToken, urlTemplate: `${appBase()}?run={workflowId}&token=${data.meta.runToken}`, mode: 'client-only' };
  }
  if (path === '/settings/hook/regenerate' && m === 'POST') {
    const meta = db.patchMeta({ runToken: randomToken(20) });
    db.log('security.trigger', 'Trigger token regenerated');
    return { token: meta.runToken };
  }

  /* ------------------------------ shortcuts ----------------------------- */
  if (path === '/shortcuts' && m === 'GET') return [...data.shortcuts].sort((a, b) => a.name.localeCompare(b.name));
  if (path === '/shortcuts' && m === 'POST') {
    const input = cleanShortcut(body);
    const doc: Shortcut = { id: uid(), ...input, runCount: 0, lastUsedAt: null, createdAt: now(), updatedAt: now(), source: 'user' };
    db.insert('shortcuts', doc);
    db.log('shortcut.create', `Created shortcut "${doc.name}"`, { id: doc.id });
    return doc;
  }
  if (path === '/shortcuts/export' && m === 'GET') {
    const items = data.shortcuts.map(({ id, runCount, lastUsedAt, createdAt, updatedAt, source, ...rest }) => rest);
    return { format: 'iphone-smart-hub/shortcuts@1', exportedAt: now(), items };
  }
  if (path === '/shortcuts/import' && m === 'POST') {
    const items = Array.isArray(body?.items) ? body.items : fail(400, 'Expected {"items":[…]}');
    if (items.length > 500) fail(400, 'Too many shortcuts');
    let imported = 0;
    for (const raw of items) {
      const input = cleanShortcut(raw);
      db.insert('shortcuts', { id: uid(), ...input, runCount: 0, lastUsedAt: null, createdAt: now(), updatedAt: now(), source: 'user' });
      imported++;
    }
    db.log('shortcut.import', `Imported ${imported} shortcut(s)`);
    return { imported };
  }

  let mm = path.match(/^\/shortcuts\/([^/]+)\/favorite$/);
  if (mm && m === 'PATCH') {
    const cur = db.get('shortcuts', mm[1]) || fail(404, 'Shortcut not found');
    return db.update('shortcuts', cur.id, { favorite: !cur.favorite, updatedAt: now() });
  }
  mm = path.match(/^\/shortcuts\/([^/]+)\/duplicate$/);
  if (mm && m === 'POST') {
    const cur = db.get('shortcuts', mm[1]) || fail(404, 'Shortcut not found');
    const doc: Shortcut = { ...cur, id: uid(), name: `${cur.name} (copy)`.slice(0, 80), runCount: 0, lastUsedAt: null, createdAt: now(), updatedAt: now(), source: 'user' };
    db.insert('shortcuts', doc);
    db.log('shortcut.create', `Duplicated shortcut "${cur.name}"`, { id: doc.id });
    return doc;
  }
  mm = path.match(/^\/shortcuts\/([^/]+)\/run$/);
  if (mm && m === 'POST') {
    const cur = db.get('shortcuts', mm[1]) || fail(404, 'Shortcut not found');
    const input = typeof body?.input === 'string' ? body.input : cur.inputTemplate;
    const runUrl = `shortcuts://run-shortcut?name=${encodeURIComponent(cur.name)}${input ? `&input=text&text=${encodeURIComponent(input)}` : ''}`;
    const doc = db.update('shortcuts', cur.id, { runCount: (cur.runCount || 0) + 1, lastUsedAt: now() })!;
    db.log('shortcut.run', `Launched shortcut "${cur.name}"`, { shortcutId: cur.id, name: cur.name });
    return { shortcut: doc, url: runUrl };
  }
  mm = path.match(/^\/shortcuts\/([^/]+)$/);
  if (mm && m === 'GET') return db.get('shortcuts', mm[1]) || fail(404, 'Shortcut not found');
  if (mm && m === 'PUT') {
    const input = cleanShortcut(body);
    const doc = db.update('shortcuts', mm[1], { ...input, updatedAt: now() }) || fail(404, 'Shortcut not found');
    db.log('shortcut.update', `Updated shortcut "${doc.name}"`, { id: doc.id });
    return doc;
  }
  if (mm && m === 'DELETE') {
    const cur = db.get('shortcuts', mm[1]) || fail(404, 'Shortcut not found');
    db.remove('shortcuts', cur.id);
    db.log('shortcut.delete', `Deleted shortcut "${cur.name}"`);
    return { ok: true };
  }

  /* ------------------------------ workflows ----------------------------- */
  if (path === '/workflows' && m === 'GET') return [...data.workflows].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (path === '/workflows' && m === 'POST') {
    const input = cleanWorkflow(body);
    const doc: Workflow = { id: uid(), ...input, createdAt: now(), updatedAt: now(), source: 'user' };
    db.insert('workflows', doc);
    db.log('workflow.create', `Saved workflow "${doc.name}"`, { id: doc.id, generatedBy: doc.generatedBy });
    return doc;
  }
  mm = path.match(/^\/workflows\/([^/]+)\/duplicate$/);
  if (mm && m === 'POST') {
    const cur = db.get('workflows', mm[1]) || fail(404, 'Workflow not found');
    const doc: Workflow = { ...cur, id: uid(), name: `${cur.name} (copy)`.slice(0, 100), status: 'draft', createdAt: now(), updatedAt: now(), source: 'user' };
    db.insert('workflows', doc);
    db.log('workflow.create', `Duplicated workflow "${cur.name}"`, { id: doc.id });
    return doc;
  }
  mm = path.match(/^\/workflows\/([^/]+)\/run$/);
  if (mm && m === 'POST') {
    let wf: Workflow;
    if (mm[1] === 'draft') {
      wf = { id: typeof body?.workflowId === 'string' ? body.workflowId : 'draft', ...cleanWorkflow(body?.workflow), createdAt: now(), updatedAt: now(), source: 'user' };
    } else {
      wf = db.get('workflows', mm[1]) || fail(404, 'Workflow not found');
    }
    const liveAI = typeof body?.liveAI === 'boolean' ? body.liveAI : data.settings.liveAIInDemo;
    const liveHttp = typeof body?.liveHttp === 'boolean' ? body.liveHttp : data.settings.liveHttpInRuns;
    let runtime = null;
    if (liveAI) runtime = pickRuntime();
    let aiCalls = 0;
    const ex = await executeWorkflow(wf, {
      input: body?.input ?? null,
      runtime,
      liveHttp,
      trigger: 'manual-test',
      onAiUse: () => aiCalls++,
    });
    for (let i = 0; i < aiCalls; i++) db.trackUsage(runtime!.id, 'workflow-ai-node', ex.status === 'success');
    db.insert('executions', ex);
    db.log('workflow.run', `Ran "${wf.name}" (${ex.status})`, { workflowId: wf.id, executionId: ex.id });
    return ex;
  }
  mm = path.match(/^\/workflows\/([^/]+)$/);
  if (mm && m === 'GET') return db.get('workflows', mm[1]) || fail(404, 'Workflow not found');
  if (mm && m === 'PUT') {
    const input = cleanWorkflow(body);
    const doc = db.update('workflows', mm[1], { ...input, updatedAt: now() }) || fail(404, 'Workflow not found');
    db.log('workflow.update', `Updated workflow "${doc.name}"`, { id: doc.id });
    return doc;
  }
  if (mm && m === 'DELETE') {
    const cur = db.get('workflows', mm[1]) || fail(404, 'Workflow not found');
    db.remove('workflows', cur.id);
    db.log('workflow.delete', `Deleted workflow "${cur.name}"`);
    return { ok: true };
  }

  /* -------------------------------- AI --------------------------------- */
  if (path === '/ai/generate-workflow' && m === 'POST') {
    const prompt = String(body?.prompt || '').trim();
    if (prompt.length < 3) fail(400, 'Prompt is too short');
    if (prompt.length > 2000) fail(400, 'Prompt is too long');
    const runtime = pickRuntime(body?.providerId);
    let result;
    try {
      result = await generateWorkflow(prompt, runtime);
    } catch (e: any) {
      if (runtime) db.trackUsage(runtime.id, 'generate-workflow', false);
      fail(502, e?.message || 'AI generation failed');
    }
    if (runtime) db.trackUsage(runtime.id, 'generate-workflow', true);
    const analysis = analyze(result!.workflow, triggerUrl());
    db.log('ai.generate', `Generated workflow draft (${result!.generatedBy})`, { prompt: prompt.slice(0, 120) });
    return { ...result, prompt, analysis, usedAI: !!runtime };
  }
  if (path === '/ai/generate-shortcut' && m === 'POST') {
    const prompt = String(body?.prompt || '').trim();
    if (prompt.length < 3) fail(400, 'Prompt is too short');
    if (prompt.length > 2000) fail(400, 'Prompt is too long');
    const providerId = String(body?.providerId || '');
    const modelId = String(body?.modelId || '');
    const runtime = pickRuntime(providerId || undefined);
    if (modelId && runtime) runtime.model = modelId;
    let result;
    try {
      result = await generateShortcut(prompt, runtime);
    } catch (e: any) {
      if (runtime) db.trackUsage(runtime.id, 'generate-shortcut', false);
      fail(502, e?.message || 'AI generation failed');
    }
    if (runtime) db.trackUsage(runtime.id, 'generate-shortcut', true);
    db.log('ai.generate-shortcut', `Generated shortcut draft (${result!.generatedBy})`, { prompt: prompt.slice(0, 120) });
    return { ...result, prompt, usedAI: !!runtime };
  }
  if (path === '/ai/compose-shortcut' && m === 'POST') {
    const prompt = String(body?.prompt || '').trim();
    if (prompt.length < 3) fail(400, 'Prompt is too short');
    if (prompt.length > 2000) fail(400, 'Prompt is too long');
    const providerId = String(body?.providerId || '');
    const modelId = String(body?.modelId || '');
    const runtime = pickRuntime(providerId || undefined);
    if (modelId && runtime) runtime.model = modelId;
    const currentWorkflow = body?.currentWorkflow;
    let result: any = null;
    try {
      result = await generateShortcutActions(prompt, runtime);
    } catch (e: any) {
      if (runtime) db.trackUsage(runtime.id, 'generate-shortcut', false);
      fail(502, e?.message || 'AI generation failed');
    }
    if (runtime) db.trackUsage(runtime.id, 'generate-shortcut', true);
    if (!result) fail(502, 'AI generation returned no result');
    db.log('ai.compose-shortcut', `Composed shortcut actions (${result.generatedBy})`, { prompt: prompt.slice(0, 120) });

    // Convert AI-generated action steps into Studio action definitions.
    const actions = (result.actions || []).map((a: any) => ({
      id: `action_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type: a.type || 'text',
      name: a.name || 'Action',
      icon: 'Sparkles',
      color: '167 139 250',
      config: a.config || {},
      inputs: {},
      outputs: {},
      position: { x: 0, y: 0 },
      description: a.description || '',
      compatibility: 'api',
    }));
    return { text: result.description || `Generated ${actions.length} actions for: ${result.name}`, actions, provider: runtime ? runtime.id : 'offline', model: runtime ? runtime.model : 'offline-rules', shortcut: { name: result.name, description: result.description } };
  }
  if (path === '/ai/analyze' && m === 'POST') {
    const wf = cleanWorkflow(body?.workflow);
    return analyze(wf, triggerUrl(String(body?.workflowId || '<WORKFLOW_ID>')));
  }
  if (path === '/ai/complete' && m === 'POST') {
    const prompt = String(body?.prompt || '').trim();
    if (!prompt) fail(400, 'Prompt is required');
    return aiComplete(prompt, { system: body?.system, providerId: body?.providerId, maxTokens: Number(body?.maxTokens) || 1200, json: !!body?.json });
  }

  /* ---------------------------- conversations --------------------------- */
  if (path === '/conversations' && m === 'GET') {
    return [...data.conversations]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ messages, ...c }) => ({ ...c, messageCount: messages.length, preview: messages.at(-1)?.content?.slice(0, 120) || '' })) as ConversationSummary[];
  }
  mm = path.match(/^\/conversations\/([^/]+)$/);
  if (mm && m === 'GET') return db.get('conversations', mm[1]) || fail(404, 'Conversation not found');
  if (mm && m === 'DELETE') {
    if (!db.remove('conversations', mm[1])) fail(404, 'Conversation not found');
    return { ok: true };
  }
  if (path === '/assistant/chat' && m === 'POST') {
    const message = String(body?.message || '').trim();
    if (!message) fail(400, 'Message is required');
    if (message.length > 4000) fail(400, 'Message is too long');
    let conv = body?.conversationId ? db.get('conversations', body.conversationId) : null;
    if (body?.conversationId && !conv) fail(404, 'Conversation not found');
    if (!conv) {
      conv = { id: uid(), title: message.slice(0, 48), providerId: '', createdAt: now(), updatedAt: now(), messages: [], source: 'user' };
      db.insert('conversations', conv);
    }
    conv!.messages.push({ role: 'user', content: message, ts: now() });
    const runtime = pickRuntime(body?.providerId);
    let reply: string;
    let meta: any = {};
    if (!runtime) {
      reply = 'No AI provider is connected yet, so I cannot answer with a model. Set a provider API key in the project **.env** file (see **AI Integrations** / .env.example), restart the app, press *Test connection* and set it as default. Your message was saved.';
      meta = { offline: true };
    } else {
      try {
        const history = conv!.messages.slice(-20).map((x) => ({ role: x.role, content: x.content }));
        reply = await complete(runtime, { system: CHAT_SYSTEM, messages: history, maxTokens: 1200 });
        db.trackUsage(runtime.id, 'chat', true);
        meta = { provider: runtime.id, model: runtime.model };
      } catch (e: any) {
        db.trackUsage(runtime.id, 'chat', false);
        reply = `The provider returned an error: ${e.message}`;
        meta = { error: true, provider: runtime.id };
      }
    }
    conv!.messages.push({ role: 'assistant', content: reply, ts: now(), ...meta });
    conv!.updatedAt = now();
    conv!.providerId = runtime?.id || conv!.providerId;
    db.update('conversations', conv!.id, conv!);
    return conv;
  }

  /* ------------------------------ providers ----------------------------- */
  if (path === '/providers' && m === 'GET') return providerViews();
  mm = path.match(/^\/providers\/([^/]+)\/test$/);
  if (mm && m === 'POST') {
    const { entry, doc } = providerDoc(mm[1]);
    const rt = runtimeFromDoc(entry, doc);
    let ok = false;
    let error = '';
    const t0 = Date.now();
    try {
      const text = await complete(rt, { messages: [{ role: 'user', content: 'Reply with the single word OK.' }], maxTokens: 16, timeoutMs: 20000 });
      ok = typeof text === 'string' && text.length > 0;
      if (!ok) error = 'Empty response';
    } catch (e: any) {
      error = e?.message || 'Unknown error';
    }
    const data2 = db.data;
    data2.providers[entry.id] = { ...data2.providers[entry.id], status: ok ? 'connected' : 'error', lastTestedAt: now(), lastError: error, updatedAt: now() };
    db.save();
    db.trackUsage(entry.id, 'test', ok);
    db.log('provider.test', `Tested ${entry.name}: ${ok ? 'connected' : 'failed'}`, { id: entry.id });
    return { ok, error, ms: Date.now() - t0, provider: providerViews().find((p) => p.id === entry.id) };
  }
  mm = path.match(/^\/providers\/([^/]+)$/);
  if (mm && m === 'PUT') {
    const { entry, doc } = providerDoc(mm[1]);
    const patch: any = {};
    if (typeof body?.enabled === 'boolean') patch.enabled = body.enabled;
    if (typeof body?.model === 'string') patch.model = body.model.trim().slice(0, 120);
    if (typeof body?.baseUrl === 'string') {
      const b = body.baseUrl.trim().slice(0, 300);
      if (b && !/^https?:\/\//i.test(b)) fail(400, 'Base URL must start with http:// or https://');
      patch.baseUrl = b.replace(/\/+$/, '');
    }
    // Phase 2: API keys are read from .env only. Any apiKey/clearKey field in
    // the request body is deliberately ignored and never stored.
    if (body?.model !== undefined || body?.baseUrl !== undefined) {
      Object.assign(patch, { status: 'untested', lastError: '' });
    }
    const data2 = db.data;
    data2.providers[entry.id] = { ...doc, ...patch, updatedAt: now() };
    db.save();
    db.log('provider.update', `Updated provider ${entry.name}`, { id: entry.id });
    return providerViews().find((p) => p.id === entry.id);
  }

  /* -------------------------------- data -------------------------------- */
  if (path === '/data/export' && m === 'GET') return db.exportAll();
  if (path === '/data/clear' && m === 'POST') {
    const target = String(body?.target || '');
    const allowed = ['history', 'demo', 'activities', 'conversations', 'clipboard', 'notes', 'tasks', 'vault'];
    if (!allowed.includes(target)) fail(400, 'Unknown clear target');
    return { removed: db.clear(target as any) };
  }
  if (path === '/data/import' && m === 'POST') return db.importAll(body);
  if (path === '/data/reset' && m === 'POST') {
    db.resetAll();
    return { ok: true };
  }

  /* ---------------------- executions / activities ----------------------- */
  if (path === '/executions' && m === 'GET') {
    let list = [...data.executions];
    const status = q.get('status');
    const from = q.get('from');
    const to = q.get('to');
    if (status && ['success', 'failed', 'running'].includes(status)) list = list.filter((e) => e.status === status);
    if (from) list = list.filter((e) => e.startedAt >= new Date(from).toISOString());
    if (to) list = list.filter((e) => e.startedAt <= new Date(new Date(to).getTime() + 86400000).toISOString());
    return list.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 500);
  }
  mm = path.match(/^\/executions\/([^/]+)$/);
  if (mm && m === 'GET') return db.get('executions', mm[1]) || fail(404, 'Execution not found');

  if (path === '/activities' && m === 'GET') {
    const limit = Math.min(Number(q.get('limit')) || 100, 500);
    const type = q.get('type') || '';
    let list = [...data.activities];
    if (type) list = list.filter((a) => a.type.startsWith(type));
    return list.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, limit) as Activity[];
  }

  /* --------------------------- analytics -------------------------------- */
  if (path === '/analytics' && m === 'GET') {
    const range = [7, 30, 90].includes(Number(q.get('range'))) ? Number(q.get('range')) : 30;
    return buildAnalytics(range);
  }
  if (path === '/dashboard' && m === 'GET') return buildDashboard();

  return fail(404, `No local handler for ${m} ${path}`);
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  try {
    return (await handle(method, url, body)) as T;
  } catch (e: any) {
    if (e instanceof ApiError) {
      if (e.status === 401 && !url.startsWith('/auth/login')) onUnauthorized?.();
      throw e;
    }
    throw new ApiError(500, e?.message || 'Local operation failed');
  }
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string) => request<T>('DELETE', url),
};

/* Re-exported for Phase 2 pages that work directly with local records. */
export type { Conversation, Execution, Note, Task, TriggerRule, Workflow };

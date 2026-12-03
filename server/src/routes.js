import express from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { config } from './config.js';
import { jwtSecret, safeEqual, uid, encryptSecret, randomToken } from './crypto.js';
import { NODE_TYPES, SUPPORT_LABELS, SUPPORT_LEVELS, classify, TRIGGER_KINDS } from './catalog.js';
import { PROVIDER_CATALOG, defaultProviderDoc, resolveRuntime, complete } from './ai/providers.js';
import { generateWorkflow, generateShortcut, generateShortcutActions, analyze } from './ai/planner.js';
import { executeWorkflow } from './executor.js';

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const now = () => new Date().toISOString();
const COOKIE = 'ish_session';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const notFound = (what) => new HttpError(404, `${what} not found`);

/* ----------------------------- validation ----------------------------- */
const ShortcutActionIn = z.object({
  type: z.string().trim().min(1).max(60),
  name: z.string().max(80).optional().default(''),
  config: z.record(z.any()).optional().default({}),
  description: z.string().max(300).optional().default(''),
});
const ShortcutIn = z.object({
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().max(40).optional().default('General'),
  description: z.string().max(300).optional().default(''),
  status: z.enum(['active', 'inactive']).optional().default('active'),
  favorite: z.boolean().optional().default(false),
  inputTemplate: z.string().max(1000).optional().default(''),
  hotkey: z.string().max(40).optional().default(''),
  actions: z.array(ShortcutActionIn).max(60).optional().default([]),
});

const NodeIn = z.object({
  id: z.string().min(1).max(60),
  type: z.enum(NODE_TYPES),
  label: z.string().max(80),
  config: z.record(z.any()).default({}),
  note: z.string().max(400).optional().default(''),
  position: z.object({ x: z.number(), y: z.number() }).default({ x: 0, y: 0 }),
});
const EdgeIn = z.object({
  id: z.string().min(1).max(160),
  source: z.string(),
  target: z.string(),
  sourceHandle: z.string().nullable().optional(),
  label: z.string().max(40).optional(),
});
const WorkflowIn = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().max(500).optional().default(''),
  status: z.enum(['draft', 'active', 'archived']).optional().default('draft'),
  nodes: z.array(NodeIn).max(60).default([]),
  edges: z.array(EdgeIn).max(120).default([]),
  generatedBy: z.string().max(100).optional(),
  prompt: z.string().max(2000).optional(),
});

function cleanWorkflow(body) {
  const w = WorkflowIn.parse(body);
  const ids = new Set(w.nodes.map((n) => n.id));
  w.nodes = w.nodes.map((n) => ({ ...n, support: classify(n) })); // classification is always server-side
  w.edges = w.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  return w;
}

const ProviderIn = z.object({
  enabled: z.boolean().optional(),
  model: z.string().trim().max(120).optional(),
  baseUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === '' || /^https?:\/\//i.test(v), 'Base URL must start with http:// or https://')
    .optional(),
  apiKey: z.string().max(500).optional(),
  clearKey: z.boolean().optional(),
});

const SettingsIn = z.object({
  theme: z.enum(['dark', 'light', 'system']).optional(),
  timezone: z.string().max(60).optional(),
  defaultProvider: z.string().max(40).optional(),
  liveAIInDemo: z.boolean().optional(),
  liveHttpInRuns: z.boolean().optional(),
  browserNotifications: z.boolean().optional(),
  displayName: z.string().trim().min(1).max(40).optional(),
});

/* ------------------------------ factory ------------------------------- */
export function buildApi(store) {
  const api = express.Router();

  /* ---- helpers bound to the store ---- */
  const log = (type, message, meta = {}) => store.insert('activities', { id: uid(), ts: now(), type, message, meta, source: 'user' });
  const trackUsage = (providerId, kind, ok) => store.insert('usage', { id: uid(), ts: now(), providerId, kind, ok, source: 'user' });
  const getSettings = async () => (await store.getDoc('settings')) || {};

  async function providerView(entry) {
    const doc = (await store.get('providers', entry.id)) || defaultProviderDoc(entry);
    const rt = resolveRuntime(entry, doc);
    const settings = await getSettings();
    return {
      id: entry.id,
      name: entry.name,
      kind: entry.kind,
      enabled: !!doc.enabled,
      model: doc.model || entry.model,
      baseUrl: doc.baseUrl ?? entry.baseUrl,
      suggestions: entry.suggestions,
      hasKey: !!rt.apiKey,
      keySource: rt.keySource,
      keyLast4: rt.keySource === 'stored' ? doc.keyLast4 : '',
      status: doc.status,
      lastTestedAt: doc.lastTestedAt,
      lastError: doc.lastError,
      isDefault: settings.defaultProvider === entry.id,
    };
  }

  /** Pick the provider runtime to use; null if none is usable.
   *  `opts.prefer` inserts a provider right after the explicitly requested one
   *  (compose-shortcut prefers Groq without changing the other AI routes). */
  async function pickRuntime(requestedId, opts = {}) {
    const settings = await getSettings();
    const order = [requestedId, opts.prefer, settings.defaultProvider, ...PROVIDER_CATALOG.map((p) => p.id)].filter(Boolean);
    for (const id of order) {
      const entry = PROVIDER_CATALOG.find((p) => p.id === id);
      if (!entry) continue;
      const doc = await store.get('providers', id);
      if (!doc?.enabled && !process.env[entry.envKey]) continue;
      const rt = resolveRuntime(entry, doc);
      if ((entry.kind === 'ollama' ? (rt.baseUrl && rt.model) : (rt.apiKey && rt.baseUrl && rt.model))) return rt;
      if (id === requestedId) throw new HttpError(400, `Provider "${entry.name}" is not fully configured (key, base URL and model are required).`);
    }
    return null;
  }

  /* ------------------------------ public ------------------------------ */
  api.get('/health', (req, res) => res.json({ ok: true, storage: store.kind, time: now() }));

  const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, try again later.' } });
  const registerLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, try again later.' } });
  const adminHash = config.admin.hash || bcrypt.hashSync(config.admin.password, 12);

  /* ---- registered users (logical `users` → meta collection, type='user') ---- */
  const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.createdAt, updatedAt: u.updatedAt });
  const findUserByEmail = async (email) => (await store.list('users')).find((u) => u.email === email) || null;
  const issueSession = (res, account) => {
    const payload = { sub: account.email, name: account.name, role: account.role };
    if (account.id) payload.uid = account.id;
    const token = jwt.sign(payload, jwtSecret, { expiresIn: '7d' });
    res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: 7 * 86400000, path: '/' });
  };

  const RegisterIn = z.object({
    name: z.string().trim().max(60).optional().default(''),
    email: z.string().trim().email('Invalid email address').max(200),
    password: z.string().min(6, 'Password must be at least 6 characters').max(200),
    role: z.enum(['admin', 'user']).optional().default('user'),
  });

  api.post(
    '/auth/register',
    registerLimiter,
    h(async (req, res) => {
      const body = RegisterIn.parse(req.body);
      const email = body.email.trim().toLowerCase();
      // Email phải là duy nhất: không trùng user đã đăng kí, không trùng tài khoản admin trong .env
      if (safeEqual(email, config.admin.email) || (await findUserByEmail(email))) {
        throw new HttpError(409, 'Email is already registered');
      }
      const ts = now();
      const user = {
        id: uid(),
        type: 'user',
        email,
        name: body.name || email.split('@')[0],
        role: body.role, // người đăng kí tự chọn role — chọn admin là có quyền admin ngay (app cá nhân)
        passwordHash: await bcrypt.hash(body.password, 12),
        createdAt: ts,
        updatedAt: ts,
      };
      await store.insert('users', user);
      issueSession(res, user); // đăng kí xong tự đăng nhập luôn
      await log('auth.register', `Registered ${email} (${user.role})`);
      res.status(201).json({ email: user.email, name: user.name, role: user.role });
    }),
  );

  api.post(
    '/auth/login',
    loginLimiter,
    h(async (req, res) => {
      const { email, password } = z.object({ email: z.string().max(200), password: z.string().max(200) }).parse(req.body);
      const em = email.trim().toLowerCase();
      // Ưu tiên tài khoản đã đăng kí trong store; không có mới fallback admin trong .env
      const user = await findUserByEmail(em);
      if (user) {
        if (!(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'Invalid email or password');
        issueSession(res, user);
        await log('auth.login', 'Signed in');
        return res.json({ email: user.email, name: user.name, role: user.role });
      }
      const okEmail = safeEqual(em, config.admin.email);
      const okPass = await bcrypt.compare(password, adminHash); // always run to keep timing similar
      if (!okEmail || !okPass) throw new HttpError(401, 'Invalid email or password');
      issueSession(res, { email: config.admin.email, name: 'Admin', role: 'admin' });
      await log('auth.login', 'Signed in');
      res.json({ email: config.admin.email, name: 'Admin', role: 'admin' });
    }),
  );
  api.post('/auth/logout', (req, res) => {
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  // Webhook for iOS Shortcuts / n8n (token-protected, not cookie-protected)
  const hookLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });
  api.post(
    '/hooks/:workflowId',
    hookLimiter,
    h(async (req, res) => {
      const meta = (await store.getDoc('meta')) || {};
      const token = req.get('x-hook-token') || req.query.token || '';
      if (!meta.hookToken || !safeEqual(token, meta.hookToken)) throw new HttpError(401, 'Invalid hook token');
      const wf = await store.get('workflows', req.params.workflowId);
      if (!wf) throw notFound('Workflow');
      if (wf.status !== 'active') throw new HttpError(409, 'Workflow is not active');
      const input = typeof req.body === 'string' ? req.body : Object.keys(req.body || {}).length ? req.body : null;
      const ex = await executeWorkflow(wf, { input, trigger: 'webhook' });
      await store.insert('executions', ex);
      await log('workflow.webhook', `Webhook ran "${wf.name}" (${ex.status})`, { workflowId: wf.id, executionId: ex.id });
      res.json({ executionId: ex.id, status: ex.status, result: ex.result, shortcutUrls: ex.steps.filter((s) => s.url).map((s) => s.url) });
    }),
  );

  /* ---------------------------- auth wall ---------------------------- */
  const requireAuth = (req, res, next) => {
    try {
      const t = req.cookies?.[COOKIE];
      if (!t) throw new Error('no token');
      req.user = jwt.verify(t, jwtSecret);
      // Token cũ (trước khi có role) của tài khoản admin .env vẫn được coi là admin
      if (!req.user.role && req.user.sub === config.admin.email) req.user.role = 'admin';
      if (!req.user.name && req.user.role === 'admin') req.user.name = 'Admin';
      next();
    } catch {
      res.status(401).json({ error: 'Not authenticated' });
    }
  };
  const requireAdmin = (req, res, next) => {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
    next();
  };
  api.get('/auth/me', requireAuth, h(async (req, res) => {
    if (req.user.uid) {
      const u = await store.get('users', req.user.uid);
      if (u) return res.json({ email: u.email, name: u.name, role: u.role });
    }
    res.json({ email: req.user.sub, name: req.user.name || 'Admin', role: req.user.role || 'user' });
  }));
  api.use(requireAuth);

  /* ------------------------------ users ------------------------------ */
  api.get(
    '/users',
    requireAdmin,
    h(async (req, res) => {
      const users = (await store.list('users')).map(publicUser).sort((a, b) => a.email.localeCompare(b.email));
      res.json(users);
    }),
  );
  api.patch(
    '/users/:id/role',
    requireAdmin,
    h(async (req, res) => {
      const { role } = z.object({ role: z.enum(['admin', 'user']) }).parse(req.body);
      const u = await store.get('users', req.params.id);
      if (!u) throw notFound('User');
      const next = await store.update('users', u.id, { role, updatedAt: now() });
      await log('user.role', `Set role of ${u.email} to ${role}`, { id: u.id });
      res.json(publicUser(next || { ...u, role }));
    }),
  );
  api.delete(
    '/users/:id',
    requireAdmin,
    h(async (req, res) => {
      const u = await store.get('users', req.params.id);
      if (!u) throw notFound('User');
      if (req.user.uid && req.user.uid === u.id) throw new HttpError(400, 'You cannot delete your own account');
      await store.remove('users', u.id);
      await log('user.delete', `Deleted user ${u.email}`, { id: u.id });
      res.json({ ok: true });
    }),
  );

  /* ------------------------------- meta ------------------------------- */
  api.get(
    '/meta',
    h(async (req, res) => {
      const demo = {};
      for (const c of ['shortcuts', 'workflows', 'executions', 'activities', 'usage', 'conversations']) {
        demo[c] = (await store.list(c)).filter((d) => d.source === 'demo').length;
      }
      res.json({
        storage: store.kind,
        nodeTypes: NODE_TYPES,
        triggerKinds: TRIGGER_KINDS,
        supportLevels: SUPPORT_LEVELS,
        supportLabels: SUPPORT_LABELS,
        demo,
        hasDemo: Object.values(demo).some((n) => n > 0),
        publicUrl: config.publicUrl,
      });
    }),
  );

  /* ----------------------------- shortcuts ---------------------------- */
  api.get('/shortcuts', h(async (req, res) => res.json((await store.list('shortcuts')).sort((a, b) => a.name.localeCompare(b.name)))));
  api.post(
    '/shortcuts',
    h(async (req, res) => {
      const body = ShortcutIn.parse(req.body);
      const doc = { id: uid(), ...body, runCount: 0, lastUsedAt: null, createdAt: now(), updatedAt: now(), source: 'user' };
      await store.insert('shortcuts', doc);
      await log('shortcut.create', `Created shortcut "${doc.name}"`, { id: doc.id });
      res.status(201).json(doc);
    }),
  );
  api.get(
    '/shortcuts/export',
    h(async (req, res) => {
      const items = (await store.list('shortcuts')).map(({ id, runCount, lastUsedAt, createdAt, updatedAt, source, ...rest }) => rest);
      res.setHeader('content-disposition', 'attachment; filename="shortcuts-export.json"');
      res.json({ format: 'iphone-smart-hub/shortcuts@1', exportedAt: now(), items });
    }),
  );
  api.post(
    '/shortcuts/import',
    h(async (req, res) => {
      const body = z.object({ items: z.array(ShortcutIn).max(500) }).parse(req.body);
      const created = [];
      for (const s of body.items) {
        const doc = { id: uid(), ...s, runCount: 0, lastUsedAt: null, createdAt: now(), updatedAt: now(), source: 'user' };
        await store.insert('shortcuts', doc);
        created.push(doc);
      }
      await log('shortcut.import', `Imported ${created.length} shortcut(s)`);
      res.status(201).json({ imported: created.length });
    }),
  );
  api.get(
    '/shortcuts/:id',
    h(async (req, res) => {
      const doc = await store.get('shortcuts', req.params.id);
      if (!doc) throw notFound('Shortcut');
      res.json(doc);
    }),
  );
  api.put(
    '/shortcuts/:id',
    h(async (req, res) => {
      const body = ShortcutIn.parse(req.body);
      const doc = await store.update('shortcuts', req.params.id, { ...body, updatedAt: now() });
      if (!doc) throw notFound('Shortcut');
      await log('shortcut.update', `Updated shortcut "${doc.name}"`, { id: doc.id });
      res.json(doc);
    }),
  );
  api.patch(
    '/shortcuts/:id/favorite',
    h(async (req, res) => {
      const cur = await store.get('shortcuts', req.params.id);
      if (!cur) throw notFound('Shortcut');
      res.json(await store.update('shortcuts', cur.id, { favorite: !cur.favorite, updatedAt: now() }));
    }),
  );
  api.post(
    '/shortcuts/:id/duplicate',
    h(async (req, res) => {
      const cur = await store.get('shortcuts', req.params.id);
      if (!cur) throw notFound('Shortcut');
      const doc = { ...cur, id: uid(), name: `${cur.name} (copy)`.slice(0, 80), runCount: 0, lastUsedAt: null, createdAt: now(), updatedAt: now(), source: 'user' };
      await store.insert('shortcuts', doc);
      await log('shortcut.create', `Duplicated shortcut "${cur.name}"`, { id: doc.id });
      res.status(201).json(doc);
    }),
  );
  // Records that the user launched it. The server cannot know whether iOS really ran it.
  api.post(
    '/shortcuts/:id/run',
    h(async (req, res) => {
      const cur = await store.get('shortcuts', req.params.id);
      if (!cur) throw notFound('Shortcut');
      const input = typeof req.body?.input === 'string' ? req.body.input : cur.inputTemplate;
      const url = `shortcuts://run-shortcut?name=${encodeURIComponent(cur.name)}${input ? `&input=text&text=${encodeURIComponent(input)}` : ''}`;
      const doc = await store.update('shortcuts', cur.id, { runCount: (cur.runCount || 0) + 1, lastUsedAt: now() });
      await log('shortcut.run', `Launched shortcut "${cur.name}"`, { shortcutId: cur.id, name: cur.name });
      res.json({ shortcut: doc, url });
    }),
  );
  api.delete(
    '/shortcuts/:id',
    h(async (req, res) => {
      const cur = await store.get('shortcuts', req.params.id);
      if (!cur || !(await store.remove('shortcuts', req.params.id))) throw notFound('Shortcut');
      await log('shortcut.delete', `Deleted shortcut "${cur.name}"`);
      res.json({ ok: true });
    }),
  );
  // Bulk delete: removes every shortcut in the workspace and reports how
  // many. Shortcuts live in one shared workspace store (no per-user
  // ownership in the data model — GET /shortcuts shows the same list to
  // every signed-in user), so this clears exactly the list the caller sees.
  api.delete(
    '/shortcuts',
    h(async (req, res) => {
      const deleted = await store.removeWhere('shortcuts');
      await log('shortcut.deleteAll', `Deleted all shortcuts (${deleted})`);
      res.json({ deleted });
    }),
  );

  /* ----------------------------- workflows ---------------------------- */
  api.get('/workflows', h(async (req, res) => res.json((await store.list('workflows')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))));
  api.get(
    '/workflows/:id',
    h(async (req, res) => {
      const wf = await store.get('workflows', req.params.id);
      if (!wf) throw notFound('Workflow');
      res.json(wf);
    }),
  );
  api.post(
    '/workflows',
    h(async (req, res) => {
      const body = cleanWorkflow(req.body);
      const doc = { id: uid(), ...body, createdAt: now(), updatedAt: now(), source: 'user' };
      await store.insert('workflows', doc);
      await log('workflow.create', `Saved workflow "${doc.name}"`, { id: doc.id, generatedBy: doc.generatedBy });
      res.status(201).json(doc);
    }),
  );
  api.put(
    '/workflows/:id',
    h(async (req, res) => {
      const body = cleanWorkflow(req.body);
      const doc = await store.update('workflows', req.params.id, { ...body, updatedAt: now() });
      if (!doc) throw notFound('Workflow');
      await log('workflow.update', `Updated workflow "${doc.name}"`, { id: doc.id });
      res.json(doc);
    }),
  );
  api.post(
    '/workflows/:id/duplicate',
    h(async (req, res) => {
      const cur = await store.get('workflows', req.params.id);
      if (!cur) throw notFound('Workflow');
      const doc = { ...cur, id: uid(), name: `${cur.name} (copy)`.slice(0, 100), status: 'draft', createdAt: now(), updatedAt: now(), source: 'user' };
      await store.insert('workflows', doc);
      await log('workflow.create', `Duplicated workflow "${cur.name}"`, { id: doc.id });
      res.status(201).json(doc);
    }),
  );
  api.delete(
    '/workflows/:id',
    h(async (req, res) => {
      const cur = await store.get('workflows', req.params.id);
      if (!cur || !(await store.remove('workflows', req.params.id))) throw notFound('Workflow');
      await log('workflow.delete', `Deleted workflow "${cur.name}"`);
      res.json({ ok: true });
    }),
  );
  // Demo run. Accepts an unsaved draft too ({workflow}) so the Composer can test before saving.
  api.post(
    '/workflows/:id/run',
    h(async (req, res) => {
      let wf;
      if (req.params.id === 'draft') {
        wf = { id: typeof req.body.workflowId === 'string' ? req.body.workflowId : 'draft', ...cleanWorkflow(req.body.workflow) };
      } else {
        wf = await store.get('workflows', req.params.id);
        if (!wf) throw notFound('Workflow');
      }
      const settings = await getSettings();
      let runtime = null;
      if (req.body?.liveAI ?? settings.liveAIInDemo) runtime = await pickRuntime();
      let aiCalls = 0;
      const ex = await executeWorkflow(wf, { input: req.body?.input ?? null, runtime, trigger: 'manual-test', onAiUse: () => aiCalls++ });
      for (let i = 0; i < aiCalls; i++) await trackUsage(runtime.id, 'workflow-ai-node', ex.status === 'success');
      await store.insert('executions', ex);
      await log('workflow.run', `Ran "${wf.name}" in demo mode (${ex.status})`, { workflowId: wf.id, executionId: ex.id });
      res.json(ex);
    }),
  );

  /* ------------------------------ AI -------------------------------- */
  api.post(
    '/ai/generate-workflow',
    h(async (req, res) => {
      const { prompt, providerId } = z.object({ prompt: z.string().trim().min(3).max(2000), providerId: z.string().optional() }).parse(req.body);
      const runtime = await pickRuntime(providerId);
      let result;
      try {
        result = await generateWorkflow(prompt, runtime);
      } catch (e) {
        if (runtime) await trackUsage(runtime.id, 'generate-workflow', false);
        throw new HttpError(502, e.message);
      }
      if (runtime) await trackUsage(runtime.id, 'generate-workflow', true);
      const analysis = analyze(result.workflow);
      await log('ai.generate', `Generated workflow draft (${result.generatedBy})`, { prompt: prompt.slice(0, 120) });
      res.json({ ...result, prompt, analysis, usedAI: !!runtime });
    }),
  );
  api.post(
    '/ai/generate-shortcut',
    h(async (req, res) => {
      const { prompt, providerId, modelId } = z.object({ prompt: z.string().trim().min(3).max(2000), providerId: z.string().optional(), modelId: z.string().optional() }).parse(req.body);
      const runtime = await pickRuntime(providerId);
      if (modelId && runtime) runtime.model = modelId;
      let result;
      try {
        result = await generateShortcut(prompt, runtime);
      } catch (e) {
        if (runtime) await trackUsage(runtime.id, 'generate-shortcut', false);
        throw new HttpError(502, e.message);
      }
      if (runtime) await trackUsage(runtime.id, 'generate-shortcut', true);
      await log('ai.generate-shortcut', `Generated shortcut draft (${result.generatedBy})`, { prompt: prompt.slice(0, 120) });
      res.json({ ...result, prompt, usedAI: !!runtime });
    }),
  );
  api.post(
    '/ai/analyze',
    h(async (req, res) => {
      const wf = cleanWorkflow(req.body.workflow);
      res.json(analyze(wf, `${config.publicUrl}/api/hooks/${req.body.workflowId || '<WORKFLOW_ID>'}`));
    }),
  );
  api.post(
    '/ai/complete',
    h(async (req, res) => {
      const { prompt, system, providerId, maxTokens, json } = z
        .object({ prompt: z.string().trim().min(1).max(20000), system: z.string().max(4000).optional(), providerId: z.string().optional(), maxTokens: z.number().int().min(1).max(8000).optional(), json: z.boolean().optional() })
        .parse(req.body);
      const runtime = await pickRuntime(providerId);
      if (!runtime) throw new HttpError(400, 'No AI provider is connected. Add a provider key on the server (AI Integrations) or set one in .env, then try again.');
      try {
        const text = await complete(runtime, { system: system || '', messages: [{ role: 'user', content: prompt }], maxTokens: maxTokens || 1200, json: !!json });
        await trackUsage(runtime.id, 'ai-complete', true);
        res.json({ text, provider: runtime.id, model: runtime.model, usedAI: true });
      } catch (e) {
        await trackUsage(runtime.id, 'ai-complete', false);
        throw new HttpError(502, e.message);
      }
    }),
  );
  api.post(
    '/ai/compose-shortcut',
    h(async (req, res) => {
      const body = z.object({
        prompt: z.string().trim().min(3).max(2000),
        providerId: z.string().optional(),
        modelId: z.string().optional(),
        // Chat history (last ~10 messages are used) + the shortcut being edited.
        history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(4000) })).max(20).optional().default([]),
        context: z.object({
          name: z.string().max(80).optional(),
          description: z.string().max(300).optional(),
          actions: z.array(ShortcutActionIn).max(60).optional().default([]),
        }).optional(),
        // Legacy field from the Studio panel: derive context from it when `context` is absent.
        currentWorkflow: z.any().optional(),
      }).parse(req.body);
      const { prompt, providerId, modelId, history } = body;
      let context = body.context || null;
      if (!context && body.currentWorkflow && typeof body.currentWorkflow === 'object') {
        const wf = body.currentWorkflow;
        context = {
          name: typeof wf.name === 'string' ? wf.name.slice(0, 80) : '',
          description: typeof wf.description === 'string' ? wf.description.slice(0, 300) : '',
          actions: Array.isArray(wf.actions)
            ? wf.actions.slice(0, 60).map((a) => ({ type: String(a?.type || 'text').slice(0, 60), name: String(a?.name || '').slice(0, 80), config: a?.config && typeof a.config === 'object' ? a.config : {}, description: '' }))
            : [],
        };
      }
      // No explicit provider -> prefer Groq (default for the Shortcut AI Assistant).
      const runtime = await pickRuntime(providerId, { prefer: 'groq' });
      if (modelId && runtime) runtime.model = modelId;
      let result;
      try {
        result = await generateShortcutActions(prompt, runtime, { history, context });
      } catch (e) {
        if (runtime) await trackUsage(runtime.id, 'generate-shortcut', false);
        throw new HttpError(502, e.message);
      }
      if (runtime) await trackUsage(runtime.id, 'generate-shortcut', true);
      await log('ai.compose-shortcut', `Composed shortcut actions (${result.generatedBy})`, { prompt: prompt.slice(0, 120) });
      const actions = (result.actions || []).map((a) => ({
        id: `action_${uid().slice(0, 10)}`,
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
      res.json({ text: result.description || `Generated ${actions.length} actions for: ${result.name}`, note: result.note || '', actions, provider: runtime ? runtime.id : 'offline', model: runtime ? runtime.model : 'offline-rules', shortcut: { name: result.name, description: result.description } });
    }),
  );

  /* ---------------------------- assistant ---------------------------- */
  const CHAT_SYSTEM = `You are the AI Assistant inside "iPhone Smart Hub", an admin dashboard for people who automate their iPhone.
Be concise and practical; reply in the user's language.
Be honest about iOS limits: a website/PWA cannot read the battery continuously, toggle Wi-Fi, read notifications, run in the background, control other apps or install Shortcuts without confirmation. Device events must come from an iOS Shortcuts Personal Automation that calls this app's webhook. If the user wants to turn an idea into an automation, tell them to press "Create workflow" in the chat toolbar or open AI Action Composer.`;

  api.get(
    '/conversations',
    h(async (req, res) => {
      const all = await store.list('conversations');
      res.json(all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(({ messages, ...c }) => ({ ...c, messageCount: messages.length, preview: messages.at(-1)?.content?.slice(0, 120) || '' })));
    }),
  );
  api.get(
    '/conversations/:id',
    h(async (req, res) => {
      const c = await store.get('conversations', req.params.id);
      if (!c) throw notFound('Conversation');
      res.json(c);
    }),
  );
  api.delete(
    '/conversations/:id',
    h(async (req, res) => {
      if (!(await store.remove('conversations', req.params.id))) throw notFound('Conversation');
      res.json({ ok: true });
    }),
  );
  api.post(
    '/assistant/chat',
    h(async (req, res) => {
      const { conversationId, message, providerId } = z
        .object({ conversationId: z.string().optional(), message: z.string().trim().min(1).max(4000), providerId: z.string().optional() })
        .parse(req.body);
      let conv = conversationId ? await store.get('conversations', conversationId) : null;
      if (conversationId && !conv) throw notFound('Conversation');
      if (!conv) {
        conv = { id: uid(), title: message.slice(0, 48), providerId: '', createdAt: now(), updatedAt: now(), messages: [], source: 'user' };
        await store.insert('conversations', conv);
      }
      conv.messages.push({ role: 'user', content: message, ts: now() });
      const runtime = await pickRuntime(providerId);
      let reply;
      let meta = {};
      if (!runtime) {
        reply = 'No AI provider is connected yet, so I cannot answer with a model. Open **AI Integrations**, add an API key for a provider, press *Test connection* and set it as default. Your message was saved.';
        meta = { offline: true };
      } else {
        try {
          const history = conv.messages.slice(-20).map((m) => ({ role: m.role, content: m.content }));
          reply = await complete(runtime, { system: CHAT_SYSTEM, messages: history, maxTokens: 1200 });
          await trackUsage(runtime.id, 'chat', true);
          meta = { provider: runtime.id, model: runtime.model };
        } catch (e) {
          await trackUsage(runtime.id, 'chat', false);
          reply = `The provider returned an error: ${e.message}`;
          meta = { error: true, provider: runtime.id };
        }
      }
      conv.messages.push({ role: 'assistant', content: reply, ts: now(), ...meta });
      conv.updatedAt = now();
      conv.providerId = runtime?.id || conv.providerId;
      await store.update('conversations', conv.id, conv);
      res.json(conv);
    }),
  );

  /* ---------------------------- providers --------------------------- */
  api.get('/providers', h(async (req, res) => res.json(await Promise.all(PROVIDER_CATALOG.map(providerView)))));
  api.put(
    '/providers/:id',
    requireAdmin,
    h(async (req, res) => {
      const entry = PROVIDER_CATALOG.find((p) => p.id === req.params.id);
      if (!entry) throw notFound('Provider');
      const body = ProviderIn.parse(req.body);
      const cur = (await store.get('providers', entry.id)) || defaultProviderDoc(entry);
      const patch = {};
      if (body.enabled !== undefined) patch.enabled = body.enabled;
      if (body.model !== undefined) patch.model = body.model;
      if (body.baseUrl !== undefined) patch.baseUrl = body.baseUrl.replace(/\/+$/, '');
      if (body.clearKey) Object.assign(patch, { apiKeyEnc: '', keyLast4: '' });
      if (body.apiKey) {
        const k = body.apiKey.trim();
        Object.assign(patch, { apiKeyEnc: encryptSecret(k), keyLast4: k.slice(-4) });
      }
      if (body.apiKey || body.clearKey || body.model !== undefined || body.baseUrl !== undefined) Object.assign(patch, { status: 'untested', lastError: '' });
      const exists = await store.get('providers', entry.id);
      if (exists) await store.update('providers', entry.id, patch);
      else await store.insert('providers', { ...cur, ...patch });
      await log('provider.update', `Updated provider ${entry.name}`, { id: entry.id });
      res.json(await providerView(entry));
    }),
  );
  api.post(
    '/providers/:id/test',
    requireAdmin,
    h(async (req, res) => {
      const entry = PROVIDER_CATALOG.find((p) => p.id === req.params.id);
      if (!entry) throw notFound('Provider');
      const doc = await store.get('providers', entry.id);
      const rt = resolveRuntime(entry, doc);
      let ok = false;
      let error = '';
      const t0 = Date.now();
      try {
        const text = await complete(rt, { messages: [{ role: 'user', content: 'Reply with the single word OK.' }], maxTokens: 16, timeoutMs: 20000 });
        ok = typeof text === 'string' && text.length > 0;
        if (!ok) error = 'Empty response';
      } catch (e) {
        error = e.message;
      }
      await store.update('providers', entry.id, { status: ok ? 'connected' : 'error', lastTestedAt: now(), lastError: error });
      await trackUsage(entry.id, 'test', ok);
      await log('provider.test', `Tested ${entry.name}: ${ok ? 'connected' : 'failed'}`, { id: entry.id });
      res.json({ ok, error, ms: Date.now() - t0, provider: await providerView(entry) });
    }),
  );

  /* ---------------------------- settings ---------------------------- */
  api.get('/settings', h(async (req, res) => res.json(await getSettings())));
  api.put(
    '/settings',
    h(async (req, res) => {
      const body = SettingsIn.parse(req.body);
      if (body.timezone) {
        try {
          new Intl.DateTimeFormat('en', { timeZone: body.timezone });
        } catch {
          throw new HttpError(400, 'Unknown timezone');
        }
      }
      if (body.defaultProvider && !PROVIDER_CATALOG.some((p) => p.id === body.defaultProvider)) throw new HttpError(400, 'Unknown provider');
      const next = { ...(await getSettings()), ...body };
      await store.setDoc('settings', next);
      await log('settings.update', 'Settings updated', { keys: Object.keys(body) });
      res.json(next);
    }),
  );
  api.get(
    '/settings/hook',
    h(async (req, res) => {
      const meta = (await store.getDoc('meta')) || {};
      res.json({ token: meta.hookToken, urlTemplate: `${config.publicUrl}/api/hooks/{workflowId}` });
    }),
  );
  api.post(
    '/settings/hook/regenerate',
    requireAdmin,
    h(async (req, res) => {
      const meta = (await store.getDoc('meta')) || {};
      meta.hookToken = randomToken(24);
      await store.setDoc('meta', meta);
      await log('security.hook', 'Webhook token regenerated');
      res.json({ token: meta.hookToken });
    }),
  );

  /* ------------------- generic collections + docs ------------------- */
  // Các loại dữ liệu dạng danh sách chưa có route riêng (notes, tasks,
  // triggers, clipboard, vault, widgets) đi qua một cửa chung này.
  const GENERIC_COLS = ['notes', 'tasks', 'triggers', 'clipboard', 'vault', 'widgets', 'executions', 'activities', 'usage', 'conversations'];
  const ItemIn = z.object({ id: z.string().min(1).max(80) }).passthrough();
  api.get(
    '/collections/:name',
    h(async (req, res) => {
      if (!GENERIC_COLS.includes(req.params.name)) throw notFound('Collection');
      res.json(await store.list(req.params.name));
    }),
  );
  api.post(
    '/collections/:name',
    h(async (req, res) => {
      if (!GENERIC_COLS.includes(req.params.name)) throw notFound('Collection');
      const doc = ItemIn.parse(req.body);
      if (await store.get(req.params.name, doc.id)) throw new HttpError(409, 'Item already exists');
      await store.insert(req.params.name, doc);
      res.status(201).json(doc);
    }),
  );
  api.put(
    '/collections/:name/:id',
    h(async (req, res) => {
      if (!GENERIC_COLS.includes(req.params.name)) throw notFound('Collection');
      const body = z.object({}).passthrough().parse(req.body || {});
      const doc = (await store.update(req.params.name, req.params.id, body)) || (await store.insert(req.params.name, { ...body, id: req.params.id }));
      res.json(doc);
    }),
  );
  api.delete(
    '/collections/:name/:id',
    h(async (req, res) => {
      if (!GENERIC_COLS.includes(req.params.name)) throw notFound('Collection');
      if (!(await store.remove(req.params.name, req.params.id))) throw notFound('Item');
      res.json({ ok: true });
    }),
  );
  api.get('/device', h(async (req, res) => res.json((await store.getDoc('device')) || { name: '', lastConnectedAt: null, notes: '' })));
  api.put(
    '/device',
    h(async (req, res) => {
      const body = z.object({ name: z.string().max(60).optional(), notes: z.string().max(1000).optional(), lastConnectedAt: z.string().nullable().optional() }).parse(req.body);
      const next = { ...((await store.getDoc('device')) || { name: '', lastConnectedAt: null, notes: '' }), ...body };
      await store.setDoc('device', next);
      res.json(next);
    }),
  );

  /** Toàn bộ dữ liệu nghiệp vụ trong một lần gọi — client nạp lúc mở app. */
  const ALL_COLS = ['shortcuts', 'workflows', 'executions', 'activities', 'usage', 'conversations', 'triggers', 'notes', 'tasks', 'clipboard', 'vault', 'widgets'];
  api.get(
    '/bootstrap',
    h(async (req, res) => {
      const out = { settings: await getSettings(), device: (await store.getDoc('device')) || { name: '', lastConnectedAt: null, notes: '' }, vaultCheck: await store.getDoc('vaultCheck') };
      const meta = (await store.getDoc('meta')) || {};
      out.runToken = meta.hookToken || '';
      for (const c of ALL_COLS) out[c] = await store.list(c);
      out.providers = (await store.list('providers')).map(({ apiKeyEnc, ...rest }) => rest);
      res.json(out);
    }),
  );
  api.put(
    '/vault-check',
    h(async (req, res) => {
      const body = z.object({}).passthrough().nullable().parse(req.body ?? null);
      await store.setDoc('vaultCheck', body);
      res.json(body ?? {});
    }),
  );

  /* ------------------------------ data ------------------------------ */
  api.get(
    '/data/export',
    h(async (req, res) => {
      const out = { format: 'iphone-smart-hub/export@2', mode: 'server', exportedAt: now(), settings: await getSettings(), device: (await store.getDoc('device')) || { name: '', lastConnectedAt: null, notes: '' }, vaultCheck: await store.getDoc('vaultCheck') };
      for (const c of ALL_COLS) out[c] = await store.list(c);
      // providers: never export keys
      out.providers = (await Promise.all(PROVIDER_CATALOG.map(providerView))).map(({ id, name, model, baseUrl, enabled }) => ({ id, name, model, baseUrl, enabled }));
      res.setHeader('content-disposition', 'attachment; filename="iphone-smart-hub-export.json"');
      res.json(out);
    }),
  );
  api.post(
    '/data/import',
    requireAdmin,
    h(async (req, res) => {
      const raw = req.body;
      if (!raw || typeof raw !== 'object') throw new HttpError(400, 'Not a valid backup file');
      const imported = {};
      for (const c of ALL_COLS) {
        if (!Array.isArray(raw[c])) continue;
        let n = 0;
        for (const item of raw[c]) {
          if (!item || typeof item !== 'object' || !item.id) continue;
          if (await store.get(c, item.id)) await store.update(c, item.id, item);
          else await store.insert(c, item);
          n++;
        }
        imported[c] = n;
      }
      if (raw.settings && typeof raw.settings === 'object') await store.setDoc('settings', { ...(await getSettings()), ...raw.settings });
      if (raw.device && typeof raw.device === 'object') await store.setDoc('device', raw.device);
      if (raw.vaultCheck && typeof raw.vaultCheck === 'object') await store.setDoc('vaultCheck', raw.vaultCheck);
      if (Array.isArray(raw.providers)) {
        for (const p of raw.providers) {
          if (!p || typeof p !== 'object' || !p.id) continue;
          const cur = await store.get('providers', p.id);
          if (!cur) continue;
          const { id, name, model, baseUrl, enabled } = p;
          await store.update('providers', p.id, { name: name ?? cur.name, model: model ?? cur.model, baseUrl: baseUrl ?? cur.baseUrl, enabled: enabled ?? cur.enabled });
        }
      }
      await log('data.import', `Imported backup (${Object.values(imported).reduce((a, b) => a + b, 0)} records)`, imported);
      res.json({ imported });
    }),
  );
  api.post(
    '/data/reset',
    requireAdmin,
    h(async (req, res) => {
      for (const c of [...ALL_COLS, 'providers']) await store.removeWhere(c);
      await store.setDoc('settings', null).catch(() => {});
      await store.setDoc('meta', {});
      await store.setDoc('device', null).catch(() => {});
      await store.setDoc('vaultCheck', null).catch(() => {});
      const { seedIfNeeded } = await import('./seed.js');
      await seedIfNeeded(store, { seedDemo: config.seedDemo });
      await log('data.reset', 'Workspace reset to a fresh seed');
      res.json({ ok: true });
    }),
  );
  api.post(
    '/data/clear',
    h(async (req, res) => {
      const { target } = z.object({ target: z.enum(['history', 'demo', 'activities', 'conversations', 'clipboard', 'notes', 'tasks', 'vault']) }).parse(req.body);
      const removed = {};
      if (target === 'history') removed.executions = await store.removeWhere('executions');
      if (target === 'activities') removed.activities = await store.removeWhere('activities');
      if (target === 'conversations') removed.conversations = await store.removeWhere('conversations');
      if (target === 'clipboard') removed.clipboard = await store.removeWhere('clipboard');
      if (target === 'notes') removed.notes = await store.removeWhere('notes');
      if (target === 'tasks') removed.tasks = await store.removeWhere('tasks');
      if (target === 'vault') {
        removed.vault = await store.removeWhere('vault');
        await store.setDoc('vaultCheck', null);
      }
      if (target === 'demo') {
        for (const c of ['shortcuts', 'workflows', 'executions', 'activities', 'usage', 'conversations']) removed[c] = await store.removeWhere(c, { source: 'demo' });
      }
      await log('data.clear', `Cleared ${target}`, removed);
      res.json({ removed });
    }),
  );

  /* --------------------- executions / activity logs --------------------- */
  api.get(
    '/executions',
    h(async (req, res) => {
      const { status, from, to } = req.query;
      let list = await store.list('executions');
      if (status && ['success', 'failed', 'running'].includes(status)) list = list.filter((e) => e.status === status);
      if (from) list = list.filter((e) => e.startedAt >= new Date(String(from)).toISOString());
      if (to) list = list.filter((e) => e.startedAt <= new Date(new Date(String(to)).getTime() + 86400000).toISOString());
      res.json(list.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 500));
    }),
  );
  api.get(
    '/executions/:id',
    h(async (req, res) => {
      const e = await store.get('executions', req.params.id);
      if (!e) throw notFound('Execution');
      res.json(e);
    }),
  );
  api.get(
    '/activities',
    h(async (req, res) => {
      const limit = Math.min(Number(req.query.limit) || 100, 500);
      const type = req.query.type ? String(req.query.type) : '';
      let list = await store.list('activities');
      if (type) list = list.filter((a) => a.type.startsWith(type));
      res.json(list.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, limit));
    }),
  );

  /* ---------------------- analytics + dashboard ---------------------- */
  const dayKey = (tz) => {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    return (d) => f.format(new Date(d));
  };

  async function buildAnalytics(range) {
    const settings = await getSettings();
    const tz = settings.timezone || 'UTC';
    const key = dayKey(tz);
    const days = [];
    const idx = new Map();
    for (let i = range - 1; i >= 0; i--) {
      const k = key(Date.now() - i * 86400000);
      if (!idx.has(k)) {
        idx.set(k, days.length);
        days.push({ date: k, aiRequests: 0, execSuccess: 0, execFailed: 0, shortcutRuns: 0, tasksCompleted: 0 });
      }
    }
    const since = Date.now() - range * 86400000;
    const demo = { aiRequests: 0, executions: 0, shortcutRuns: 0 };
    for (const u of await store.list('usage')) {
      const i = idx.get(key(u.ts));
      if (i !== undefined && new Date(u.ts) >= since) {
        days[i].aiRequests++;
        if (u.source === 'demo') demo.aiRequests++;
      }
    }
    for (const e of await store.list('executions')) {
      const i = idx.get(key(e.startedAt));
      if (i !== undefined) {
        days[i][e.status === 'failed' ? 'execFailed' : 'execSuccess']++;
        if (e.source === 'demo') demo.executions++;
      }
    }
    const usage = new Map();
    for (const a of await store.list('activities')) {
      if (a.type !== 'shortcut.run') continue;
      const i = idx.get(key(a.ts));
      if (i === undefined) continue;
      days[i].shortcutRuns++;
      const name = a.meta?.name || 'Unknown';
      usage.set(name, (usage.get(name) || 0) + 1);
      if (a.source === 'demo') demo.shortcutRuns++;
    }
    for (const t of await store.list('tasks')) {
      if (t.status !== 'done' || !t.completedAt) continue;
      const i = idx.get(key(t.completedAt));
      if (i !== undefined) {
        days[i].tasksCompleted++;
        if (t.source === 'demo') demo.tasksCompleted = (demo.tasksCompleted || 0) + 1;
      }
    }
    const shortcutUsage = [...usage.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8);
    return { range, timezone: tz, days, shortcutUsage, demo, hasDemo: Object.values(demo).some((n) => n > 0) };
  }

  api.get(
    '/analytics',
    h(async (req, res) => {
      const range = [7, 30, 90].includes(Number(req.query.range)) ? Number(req.query.range) : 30;
      res.json(await buildAnalytics(range));
    }),
  );

  api.get(
    '/dashboard',
    h(async (req, res) => {
      const [shortcuts, workflows, executions, usage, activities, conversations] = await Promise.all(
        ['shortcuts', 'workflows', 'executions', 'usage', 'activities', 'conversations'].map((c) => store.list(c)),
      );
      const t = Date.now();
      const inWin = (iso, from, to) => {
        const v = new Date(iso).getTime();
        return v >= from && v < to;
      };
      const w30 = [t - 30 * 86400000, t + 1];
      const p30 = [t - 60 * 86400000, t - 30 * 86400000];
      const ai30 = usage.filter((u) => inWin(u.ts, ...w30));
      const aiPrev = usage.filter((u) => inWin(u.ts, ...p30));
      const ok30 = executions.filter((e) => e.status === 'success' && inWin(e.startedAt, ...w30));
      const okPrev = executions.filter((e) => e.status === 'success' && inWin(e.startedAt, ...p30));
      const delta = (a, b) => (b === 0 ? null : Math.round(((a - b) / b) * 100));
      const activeWf = workflows.filter((w) => w.status === 'active');
      const analytics = await buildAnalytics(14);
      const spark = (k) => analytics.days.map((d) => d[k]);
      const demoOf = (arr) => arr.filter((x) => x.source === 'demo').length;
      const settings = await getSettings();
      const providers = await Promise.all(PROVIDER_CATALOG.map(providerView));
      res.json({
        stats: {
          shortcuts: { value: shortcuts.length, demo: demoOf(shortcuts), delta: null },
          workflows: { value: activeWf.length, total: workflows.length, demo: demoOf(activeWf), delta: null },
          aiRequests: { value: ai30.length, demo: demoOf(ai30), delta: delta(ai30.length, aiPrev.length), spark: spark('aiRequests') },
          tasksCompleted: { value: ok30.length, demo: demoOf(ok30), delta: delta(ok30.length, okPrev.length), spark: spark('execSuccess') },
        },
        recentActivities: activities.sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 8),
        favoriteShortcuts: shortcuts.filter((s) => s.favorite).slice(0, 6),
        recentWorkflows: workflows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5).map(({ nodes, edges, ...w }) => ({ ...w, nodeCount: nodes.length })),
        recentConversations: conversations.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4).map(({ messages, ...c }) => ({ ...c, preview: messages.at(-1)?.content?.slice(0, 100) || '' })),
        aiUsage: {
          providers: providers.filter((p) => p.enabled || p.hasKey).map((p) => ({ id: p.id, name: p.name, status: p.status, isDefault: p.isDefault, model: p.model })),
          defaultProvider: settings.defaultProvider || null,
          requests30d: ai30.length,
          failed30d: ai30.filter((u) => u.ok === false).length,
        },
        analytics14: analytics.days,
      });
    }),
  );

  return api;
}

export { HttpError };

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ish-test-'));
process.env.DATA_DIR = tmp;
process.env.APP_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.ADMIN_EMAIL = 'admin@test.local';
process.env.ADMIN_PASSWORD = 'pw-for-tests';
process.env.SEED_DEMO_DATA = 'true';
process.env.NODE_ENV = 'test';
for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'DEEPSEEK_API_KEY', 'GROQ_API_KEY', 'CUSTOM_API_KEY']) delete process.env[k];

const { createApp } = await import('../src/index.js');

let server, base, mock, mockBase, cookie = '', store;
let lastAiBody = null;
const SECRET_KEY = 'sk-test-VERY-SECRET-1234';

const api = async (method, url, body, opts = {}) => {
  const res = await fetch(base + url, {
    method,
    headers: { 'content-type': 'application/json', ...(opts.noAuth ? {} : { cookie }), ...(opts.headers || {}) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = text;
  }
  // API responses use the standard envelope {status, code, msg, data};
  // expose the payload as `json` (as before) and the envelope as `env`.
  const isEnv = parsed && typeof parsed === 'object' && 'status' in parsed && 'code' in parsed && 'msg' in parsed && 'data' in parsed;
  return { status: res.status, json: isEnv ? parsed.data : parsed, env: isEnv ? parsed : null, res };
};

before(async () => {
  // Mock OpenAI-compatible provider
  mock = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      if (req.headers.authorization !== `Bearer ${SECRET_KEY}`) {
        res.writeHead(401, { 'content-type': 'application/json' });
        return res.end(JSON.stringify({ error: { message: 'bad key' } }));
      }
      const body = JSON.parse(b || '{}');
      lastAiBody = body;
      const wantsJson = body.response_format?.type === 'json_object';
      const content = wantsJson && body.model === 'openai/gpt-oss-120b'
        ? JSON.stringify({
            name: 'Arrive Home Wi-Fi',
            description: 'Composed by the Groq mock.',
            note: 'Mock note: triggers live in a Personal Automation (Arrive), not in the Shortcut itself.',
            actions: [
              { type: 'get_current_location', name: 'Get Current Location', config: {}, description: 'One-shot GPS read' },
              { type: 'set_airplane_mode', name: 'Set Airplane Mode', config: { Mode: 'Off' }, description: 'Turns Airplane Mode off' },
              { type: 'show_notification', name: 'Show Notification', config: { NotificationActionTitle: 'Wi-Fi', NotificationActionBody: 'Turn Wi-Fi on at home.' }, description: 'Reminder notification' },
            ],
          })
        : wantsJson
        ? JSON.stringify({
            name: 'Mock plan',
            description: 'from mock',
            nodes: [
              { id: 'a', type: 'trigger', label: 'Start', config: { triggerKind: 'manual' } },
              { id: 'b', type: 'ai', label: 'Think', config: { prompt: 'hi' } },
              { id: 'c', type: 'output', label: 'Show', config: { destination: 'in-app' } },
            ],
            edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
          })
        : 'OK';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r));
  mockBase = `http://127.0.0.1:${mock.address().port}`;

  const made = await createApp();
  store = made.store;
  server = made.app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(async () => {
  server.close();
  mock.close();
  await store.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('health is public, protected routes require auth', async () => {
  assert.equal((await api('GET', '/health', undefined, { noAuth: true })).status, 200);
  assert.equal((await api('GET', '/shortcuts', undefined, { noAuth: true })).status, 401);
  assert.equal((await api('GET', '/providers', undefined, { noAuth: true })).status, 401);
});

test('login rejects bad credentials and accepts good ones', async () => {
  const bad = await api('POST', '/auth/login', { email: 'admin@test.local', password: 'nope' }, { noAuth: true });
  assert.equal(bad.status, 401);
  const ok = await api('POST', '/auth/login', { email: 'admin@test.local', password: 'pw-for-tests' }, { noAuth: true });
  assert.equal(ok.status, 200);
  cookie = ok.res.headers.get('set-cookie').split(';')[0];
  assert.match(ok.res.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal((await api('GET', '/auth/me')).status, 200);
});

test('seed data exists and is flagged as demo', async () => {
  const meta = (await api('GET', '/meta')).json;
  assert.equal(meta.hasDemo, true);
  assert.ok(meta.demo.shortcuts > 0);
  const sc = (await api('GET', '/shortcuts')).json;
  assert.ok(sc.every((s) => s.source === 'demo'));
});

test('shortcuts CRUD + duplicate + favorite + run + import/export', async () => {
  const c = await api('POST', '/shortcuts', { name: 'My Test', category: 'Test' });
  assert.equal(c.status, 201);
  assert.equal(c.json.source, 'user');
  const id = c.json.id;
  assert.equal((await api('POST', '/shortcuts', { name: '' })).status, 400);
  const u = await api('PUT', `/shortcuts/${id}`, { name: 'My Test 2', category: 'Test', favorite: true });
  assert.equal(u.json.name, 'My Test 2');
  const d = await api('POST', `/shortcuts/${id}/duplicate`);
  assert.equal(d.status, 201);
  assert.match(d.json.name, /\(copy\)/);
  const f = await api('PATCH', `/shortcuts/${id}/favorite`);
  assert.equal(f.json.favorite, false);
  const run = await api('POST', `/shortcuts/${id}/run`, { input: 'hello world' });
  assert.match(run.json.url, /^shortcuts:\/\/run-shortcut\?name=My%20Test%202&input=text&text=hello%20world$/);
  assert.equal(run.json.shortcut.runCount, 1);
  const exp = await api('GET', '/shortcuts/export');
  assert.equal(exp.json.format, 'iphone-smart-hub/shortcuts@1');
  const imp = await api('POST', '/shortcuts/import', { items: [{ name: 'Imported' }] });
  assert.equal(imp.json.imported, 1);
  assert.equal((await api('DELETE', `/shortcuts/${id}`)).status, 200);
  assert.equal((await api('DELETE', `/shortcuts/${id}`)).status, 404);
});

test('offline planner: battery prompt is honest about iOS limits', async () => {
  const r = await api('POST', '/ai/generate-workflow', { prompt: 'Khi pin dưới 20%, hãy nhắc tôi bật chế độ tiết kiệm pin.' });
  assert.equal(r.status, 200);
  assert.equal(r.json.generatedBy, 'offline-rules');
  assert.equal(r.json.usedAI, false);
  const trig = r.json.workflow.nodes[0];
  assert.equal(trig.type, 'trigger');
  assert.equal(trig.config.triggerKind, 'device-event');
  assert.equal(trig.support, 'shortcuts'); // not "web"
  assert.ok(r.json.analysis.deployment.some((s) => /Personal Automation|Automation/i.test(s)));
});

test('offline planner marks Wi-Fi toggling as unsupported', async () => {
  const r = await api('POST', '/ai/generate-workflow', { prompt: 'Tự động bật wifi khi tôi về nhà' });
  assert.ok(r.json.workflow.nodes.some((n) => n.type === 'unsupported' && n.support === 'unsupported'));
  assert.ok(r.json.analysis.unsupported.length >= 1);
});

test('workflow CRUD, server-side classification, demo run, history', async () => {
  const gen = (await api('POST', '/ai/generate-workflow', { prompt: 'Mỗi sáng lúc 7h, tổng hợp lịch trình hôm nay.' })).json;
  const forged = gen.workflow.nodes.map((n) => ({ ...n, support: 'web' })); // client cannot forge support level
  const c = await api('POST', '/workflows', { ...gen.workflow, nodes: forged, status: 'active', generatedBy: gen.generatedBy });
  assert.equal(c.status, 201);
  assert.equal(c.json.nodes[0].support, 'api'); // schedule trigger => needs scheduler
  const id = c.json.id;
  assert.equal((await api('GET', `/workflows/${id}`)).json.name, c.json.name);
  const up = await api('PUT', `/workflows/${id}`, { ...c.json, name: 'Renamed' });
  assert.equal(up.json.name, 'Renamed');
  const run = await api('POST', `/workflows/${id}/run`, {});
  assert.equal(run.status, 200);
  assert.equal(run.json.status, 'success');
  assert.equal(run.json.mode, 'demo');
  assert.ok(run.json.steps.length >= 2);
  assert.ok(run.json.steps.every((s) => s.status !== 'live')); // nothing real happened
  const hist = (await api('GET', '/executions?status=success')).json;
  assert.ok(hist.find((e) => e.id === run.json.id));
  const draftRun = await api('POST', '/workflows/draft/run', { workflow: gen.workflow });
  assert.equal(draftRun.json.status, 'success');
  assert.equal((await api('DELETE', `/workflows/${id}`)).status, 200);
  assert.equal((await api('GET', `/workflows/${id}`)).status, 404);
});

test('condition branches follow the chosen demo outcome; shortcut steps need the device', async () => {
  const wf = {
    name: 'Branching',
    status: 'draft',
    nodes: [
      { id: 't', type: 'trigger', label: 'T', config: { triggerKind: 'manual' }, position: { x: 0, y: 0 } },
      { id: 'c', type: 'condition', label: 'C', config: { demoOutcome: 'false' }, position: { x: 0, y: 0 } },
      { id: 'y', type: 'shortcut', label: 'Yes', config: { shortcutName: 'Say Yes' }, position: { x: 0, y: 0 } },
      { id: 'n', type: 'unsupported', label: 'No', config: { reason: 'x' }, position: { x: 0, y: 0 } },
    ],
    edges: [
      { id: 'e1', source: 't', target: 'c' },
      { id: 'e2', source: 'c', target: 'y', sourceHandle: 'true' },
      { id: 'e3', source: 'c', target: 'n', sourceHandle: 'false' },
    ],
  };
  const r = (await api('POST', '/workflows/draft/run', { workflow: wf })).json;
  assert.deepEqual(r.steps.map((s) => s.nodeId), ['t', 'c', 'n']);
  wf.nodes[1].config.demoOutcome = 'true';
  const r2 = (await api('POST', '/workflows/draft/run', { workflow: wf })).json;
  assert.deepEqual(r2.steps.map((s) => s.nodeId), ['t', 'c', 'y']);
  assert.equal(r2.steps[2].status, 'needs-device');
  assert.match(r2.steps[2].url, /^shortcuts:\/\/run-shortcut\?name=Say%20Yes/);
});

test('AI provider: key is encrypted at rest, never returned; test + generate via mock', async () => {
  const put = await api('PUT', '/providers/custom', { enabled: true, baseUrl: mockBase, model: 'mock-1', apiKey: SECRET_KEY });
  assert.equal(put.status, 200);
  assert.equal(put.json.hasKey, true);
  assert.equal(put.json.keyLast4, '1234');
  assert.equal(JSON.stringify(put.json).includes(SECRET_KEY), false);
  const list = await api('GET', '/providers');
  assert.equal(JSON.stringify(list.json).includes(SECRET_KEY), false);
  await store.flush();
  const raw = fs.readFileSync(path.join(tmp, 'db.json'), 'utf8');
  assert.equal(raw.includes(SECRET_KEY), false, 'plaintext key must not be on disk');

  const t = await api('POST', '/providers/custom/test');
  assert.equal(t.json.ok, true);
  assert.equal(t.json.provider.status, 'connected');

  assert.equal((await api('PUT', '/settings', { defaultProvider: 'custom' })).status, 200);
  const g = await api('POST', '/ai/generate-workflow', { prompt: 'Do something smart' });
  assert.equal(g.status, 200);
  assert.equal(g.json.usedAI, true);
  assert.match(g.json.generatedBy, /^ai:custom:mock-1$/);
  assert.equal(g.json.workflow.nodes.length, 3);

  const chat = await api('POST', '/assistant/chat', { message: 'hello' });
  assert.equal(chat.json.messages.at(-1).role, 'assistant');
  assert.equal(chat.json.messages.at(-1).provider, 'custom');

  // wrong key => test reports error but never leaks it
  await api('PUT', '/providers/custom', { apiKey: 'wrong-key-0000' });
  const bad = await api('POST', '/providers/custom/test');
  assert.equal(bad.json.ok, false);
  assert.match(bad.json.error, /401/);
  assert.equal(JSON.stringify(bad.json).includes('wrong-key-0000'), false);
  await api('PUT', '/providers/custom', { apiKey: SECRET_KEY });
});

test('assistant without provider is honest (no fake AI answer)', async () => {
  await api('PUT', '/providers/custom', { clearKey: true, enabled: false });
  await api('PUT', '/settings', { defaultProvider: '' });
  const chat = await api('POST', '/assistant/chat', { message: 'hi there' });
  assert.equal(chat.json.messages.at(-1).offline, true);
  assert.match(chat.json.messages.at(-1).content, /No AI provider/);
});

test('webhook requires the token and an active workflow', async () => {
  const wf = (await api('GET', '/workflows')).json.find((w) => w.status === 'active');
  const noTok = await api('POST', `/hooks/${wf.id}`, { a: 1 }, { noAuth: true });
  assert.equal(noTok.status, 401);
  const { token } = (await api('GET', '/settings/hook')).json;
  const ok = await api('POST', `/hooks/${wf.id}`, { text: 'hi' }, { noAuth: true, headers: { 'x-hook-token': token } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.status, 'success');
  const draft = (await api('GET', '/workflows')).json.find((w) => w.status === 'draft');
  const nd = await api('POST', `/hooks/${draft.id}`, {}, { noAuth: true, headers: { 'x-hook-token': token } });
  assert.equal(nd.status, 409);
});

test('dashboard + analytics report demo counts', async () => {
  const d = (await api('GET', '/dashboard')).json;
  assert.ok(d.stats.shortcuts.value >= 1);
  assert.ok('demo' in d.stats.aiRequests);
  assert.equal(d.analytics14.length, 14);
  const a = (await api('GET', '/analytics?range=7')).json;
  assert.equal(a.days.length, 7);
  assert.equal(a.hasDemo, true);
});

test('settings validation + data management', async () => {
  assert.equal((await api('PUT', '/settings', { timezone: 'Not/AZone' })).status, 400);
  assert.equal((await api('PUT', '/settings', { theme: 'light', timezone: 'Asia/Ho_Chi_Minh' })).status, 200);
  const exp = await api('GET', '/data/export');
  assert.equal(JSON.stringify(exp.json).includes(SECRET_KEY), false);
  const cleared = await api('POST', '/data/clear', { target: 'demo' });
  assert.ok(cleared.json.removed.shortcuts > 0);
  const meta = (await api('GET', '/meta')).json;
  assert.equal(Object.values(meta.demo).reduce((a, b) => a + b, 0), 0);
  const h = await api('POST', '/data/clear', { target: 'history' });
  assert.equal(h.status, 200);
  assert.equal((await api('GET', '/executions')).json.length, 0);
});

test('envelope: success and error responses share the same 4-field shape', async () => {
  const ok = await api('GET', '/health', undefined, { noAuth: true });
  assert.deepEqual(Object.keys(ok.env).sort(), ['code', 'data', 'msg', 'status']);
  assert.equal(ok.env.status, true);
  assert.equal(ok.env.code, 200);
  assert.equal(ok.env.msg, 'success');
  assert.equal(ok.env.data.storage, 'file');

  const unauth = await api('GET', '/shortcuts', undefined, { noAuth: true });
  assert.equal(unauth.status, 401);
  assert.deepEqual(Object.keys(unauth.env).sort(), ['code', 'data', 'msg', 'status']);
  assert.equal(unauth.env.status, false);
  assert.equal(unauth.env.code, 401);
  assert.ok(unauth.env.msg.length > 0);
  assert.deepEqual(unauth.env.data, []);

  const badLogin = await api('POST', '/auth/login', { email: 'admin@test.local', password: 'nope' }, { noAuth: true });
  assert.equal(badLogin.env.status, false);
  assert.equal(badLogin.env.code, 401);
  assert.deepEqual(badLogin.env.data, []);

  const invalid = await api('POST', '/shortcuts', { name: '' });
  assert.equal(invalid.status, 400);
  assert.equal(invalid.env.status, false);
  assert.equal(invalid.env.code, 400);
  assert.deepEqual(invalid.env.data, []);

  const missing = await api('GET', '/shortcuts/does-not-exist');
  assert.equal(missing.status, 404);
  assert.equal(missing.env.status, false);
  assert.equal(missing.env.code, 404);
});

test('generic collections + device + bootstrap + data import round-trip', async () => {
  const note = { id: 'note-test-1', title: 'Hello', body: 'from test', tags: [], pinned: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), source: 'user' };
  const c = await api('POST', '/collections/notes', note);
  assert.equal(c.status, 201);
  const list = (await api('GET', '/collections/notes')).json;
  assert.ok(list.find((n) => n.id === note.id));
  const up = await api('PUT', `/collections/notes/${note.id}`, { ...note, title: 'Hello 2' });
  assert.equal(up.json.title, 'Hello 2');
  assert.equal((await api('GET', '/collections/bogus')).status, 404);

  const dev = await api('PUT', '/device', { name: 'Test Phone' });
  assert.equal(dev.json.name, 'Test Phone');
  assert.equal((await api('GET', '/device')).json.name, 'Test Phone');

  const boot = (await api('GET', '/bootstrap')).json;
  assert.ok(Array.isArray(boot.notes));
  assert.ok(Array.isArray(boot.shortcuts));
  assert.ok(boot.settings && typeof boot.settings === 'object');
  assert.equal(JSON.stringify(boot.providers).includes('apiKeyEnc'), false);

  const imp = await api('POST', '/data/import', { format: 'iphone-smart-hub/export@2', tasks: [{ id: 'task-test-1', title: 'Imported task', status: 'todo', createdAt: new Date().toISOString(), source: 'user' }] });
  assert.equal(imp.json.imported.tasks, 1);
  const tasks = (await api('GET', '/collections/tasks')).json;
  assert.ok(tasks.find((t) => t.id === 'task-test-1'));

  assert.equal((await api('DELETE', `/collections/notes/${note.id}`)).status, 200);
  assert.equal((await api('DELETE', `/collections/notes/${note.id}`)).status, 404);
});

const sessionOf = (r) => (r.res.headers.get('set-cookie') || '').split(';')[0];
const asUser = (cookieHeader) => ({ headers: { cookie: cookieHeader } });

test('auth: register user (role user), duplicate 409, login again, admin-only routes 403', async () => {
  const reg = await api('POST', '/auth/register', { name: 'Test User', email: 'user1@test.local', password: 'secret1', role: 'user' }, { noAuth: true });
  assert.equal(reg.status, 201);
  assert.equal(reg.env.status, true);
  assert.equal(reg.env.code, 201);
  assert.equal(reg.json.email, 'user1@test.local');
  assert.equal(reg.json.name, 'Test User');
  assert.equal(reg.json.role, 'user');
  assert.equal('passwordHash' in reg.json, false);
  const userCookie = sessionOf(reg); // đăng kí xong tự đăng nhập luôn
  assert.match(userCookie, /^ish_session=/);

  const me = await api('GET', '/auth/me', undefined, asUser(userCookie));
  assert.equal(me.status, 200);
  assert.equal(me.json.role, 'user');
  assert.equal(me.json.name, 'Test User');

  // route thường vẫn dùng được với role user
  assert.equal((await api('GET', '/shortcuts', undefined, asUser(userCookie))).status, 200);

  // route quản trị bị chặn 403 đúng envelope
  for (const [method, url, body] of [
    ['POST', '/data/reset', {}],
    ['POST', '/data/import', {}],
    ['PUT', '/providers/openai', { model: 'x' }],
    ['POST', '/providers/openai/test', {}],
    ['POST', '/settings/hook/regenerate', {}],
    ['GET', '/users', undefined],
  ]) {
    const r = await api(method, url, body, asUser(userCookie));
    assert.equal(r.status, 403, `${method} ${url}`);
    assert.equal(r.env.status, false);
    assert.equal(r.env.code, 403);
    assert.deepEqual(r.env.data, []);
  }

  // email trùng (không phân biệt hoa thường) → 409 envelope
  const dup = await api('POST', '/auth/register', { email: 'USER1@test.local', password: 'secret2' }, { noAuth: true });
  assert.equal(dup.status, 409);
  assert.equal(dup.env.status, false);
  assert.equal(dup.env.code, 409);
  assert.deepEqual(dup.env.data, []);
  // email trùng tài khoản admin trong .env → 409
  assert.equal((await api('POST', '/auth/register', { email: 'admin@test.local', password: 'secret2' }, { noAuth: true })).status, 409);
  // mật khẩu quá ngắn → 400
  assert.equal((await api('POST', '/auth/register', { email: 'short@test.local', password: '123' }, { noAuth: true })).status, 400);
  // role lạ → 400
  assert.equal((await api('POST', '/auth/register', { email: 'weird@test.local', password: 'secret1', role: 'root' }, { noAuth: true })).status, 400);

  // đăng nhập lại bằng tài khoản vừa đăng kí
  const li = await api('POST', '/auth/login', { email: 'user1@test.local', password: 'secret1' }, { noAuth: true });
  assert.equal(li.status, 200);
  assert.equal(li.json.role, 'user');
  assert.equal((await api('POST', '/auth/login', { email: 'user1@test.local', password: 'wrong-pw' }, { noAuth: true })).status, 401);
});

test('auth: register choosing admin gets admin rights immediately; user management works', async () => {
  const reg = await api('POST', '/auth/register', { name: 'Boss', email: 'boss@test.local', password: 'secret9', role: 'admin' }, { noAuth: true });
  assert.equal(reg.status, 201);
  assert.equal(reg.json.role, 'admin');
  const bossCookie = sessionOf(reg);

  const me = await api('GET', '/auth/me', undefined, asUser(bossCookie));
  assert.equal(me.json.role, 'admin');
  assert.equal(me.json.name, 'Boss');

  // admin gọi được route quản trị: danh sách user (không lộ passwordHash)
  const users = await api('GET', '/users', undefined, asUser(bossCookie));
  assert.equal(users.status, 200);
  assert.ok(users.json.length >= 2);
  assert.ok(users.json.every((u) => !('passwordHash' in u) && u.email && u.role));

  // đổi role qua PATCH rồi đổi lại
  const target = users.json.find((u) => u.email === 'user1@test.local');
  assert.ok(target);
  const up = await api('PATCH', `/users/${target.id}/role`, { role: 'admin' }, asUser(bossCookie));
  assert.equal(up.status, 200);
  assert.equal(up.json.role, 'admin');
  const down = await api('PATCH', `/users/${target.id}/role`, { role: 'user' }, asUser(bossCookie));
  assert.equal(down.json.role, 'user');

  // không tự xoá chính mình; xoá user khác thì được
  const boss = users.json.find((u) => u.email === 'boss@test.local');
  assert.equal((await api('DELETE', `/users/${boss.id}`, undefined, asUser(bossCookie))).status, 400);
  assert.equal((await api('DELETE', `/users/${target.id}`, undefined, asUser(bossCookie))).status, 200);
  assert.equal((await api('POST', '/auth/login', { email: 'user1@test.local', password: 'secret1' }, { noAuth: true })).status, 401);
});

test('auth: env admin account still logs in with role admin', async () => {
  const me = await api('GET', '/auth/me'); // global cookie = env admin từ test login trước
  assert.equal(me.status, 200);
  assert.equal(me.json.email, 'admin@test.local');
  assert.equal(me.json.name, 'Admin');
  assert.equal(me.json.role, 'admin');
  assert.equal((await api('GET', '/users')).status, 200); // admin-only, env admin qua được
});

test('compose-shortcut: Groq is preferred by default; history + context accepted; note returned', async () => {
  // Groq (mock) AND OpenAI (mock, earlier in the catalog) are both usable.
  // Without an explicit providerId the compose route must prefer Groq.
  const g = await api('PUT', '/providers/groq', { enabled: true, baseUrl: mockBase, model: 'openai/gpt-oss-120b', apiKey: SECRET_KEY });
  assert.equal(g.status, 200);
  assert.equal(g.json.model, 'openai/gpt-oss-120b');
  const o = await api('PUT', '/providers/openai', { enabled: true, baseUrl: mockBase, model: 'mock-openai', apiKey: SECRET_KEY });
  assert.equal(o.status, 200);

  const r = await api('POST', '/ai/compose-shortcut', {
    prompt: 'When I arrive home, turn on Wi-Fi.',
    history: [
      { role: 'user', content: 'hi, help me build a shortcut' },
      { role: 'assistant', content: 'Sure, what should it do?' },
    ],
    context: { name: 'Draft Shortcut', description: 'wip', actions: [{ type: 'text', name: 'Text', config: { content: 'x' } }] },
  });
  assert.equal(r.status, 200);
  assert.equal(r.env.status, true);
  assert.equal(r.env.code, 200);
  assert.equal(r.json.provider, 'groq');
  assert.equal(r.json.model, 'openai/gpt-oss-120b');
  assert.match(r.json.note, /Personal Automation/);
  assert.equal(r.json.actions.length, 3);
  assert.equal(r.json.actions[1].type, 'set_airplane_mode');
  assert.equal(r.json.actions[1].config.Mode, 'Off');
  assert.equal(r.json.actions[2].config.NotificationActionTitle, 'Wi-Fi');
  assert.equal(r.json.shortcut.name, 'Arrive Home Wi-Fi');

  // The provider really received the chat history + context as messages.
  const sent = (lastAiBody.messages || []).map((m) => m.content).join('\n');
  assert.match(sent, /help me build a shortcut/);
  assert.match(sent, /Draft Shortcut/);
  assert.match(sent, /When I arrive home, turn on Wi-Fi\./);

  // Invalid history role is rejected by validation.
  const bad = await api('POST', '/ai/compose-shortcut', { prompt: 'hello there', history: [{ role: 'system', content: 'x' }] });
  assert.equal(bad.status, 400);
  assert.equal(bad.env.status, false);

  // Clean up so later state stays provider-less by default.
  await api('PUT', '/providers/groq', { clearKey: true, enabled: false });
  await api('PUT', '/providers/openai', { clearKey: true, enabled: false });
});

test('compose-shortcut offline fallback: arrive-home Wi-Fi returns steps + iOS limit note', async () => {
  const r = await api('POST', '/ai/compose-shortcut', { prompt: 'When I arrive home, turn on Wi-Fi.' });
  assert.equal(r.status, 200);
  assert.equal(r.json.provider, 'offline');
  assert.match(r.json.note, /Personal Automation/);
  const types = r.json.actions.map((a) => a.type);
  assert.ok(types.includes('get_current_location'));
  assert.ok(types.includes('show_notification'));
  const notif = r.json.actions.find((a) => a.type === 'show_notification');
  assert.ok(notif.config.NotificationActionTitle);
});

test('shortcut actions field round-trips through CRUD and is validated', async () => {
  const actions = [
    { type: 'get_current_location', name: 'Get Current Location', config: {}, description: 'GPS' },
    { type: 'show_notification', name: 'Show Notification', config: { NotificationActionTitle: 'Hi', NotificationActionBody: 'Body' }, description: 'Notify' },
  ];
  const c = await api('POST', '/shortcuts', { name: 'With Steps', category: 'Test', actions });
  assert.equal(c.status, 201);
  assert.deepEqual(c.json.actions, actions);
  const got = await api('GET', `/shortcuts/${c.json.id}`);
  assert.deepEqual(got.json.actions, actions);

  const fewer = [actions[0]];
  const u = await api('PUT', `/shortcuts/${c.json.id}`, { name: 'With Steps', category: 'Test', actions: fewer });
  assert.equal(u.status, 200);
  assert.deepEqual(u.json.actions, fewer);

  const tooMany = await api('POST', '/shortcuts', { name: 'Too Many', actions: Array.from({ length: 61 }, () => ({ type: 'text', name: 'Text' })) });
  assert.equal(tooMany.status, 400);
  assert.equal(tooMany.env.status, false);

  assert.equal((await api('DELETE', `/shortcuts/${c.json.id}`)).status, 200);
});

test('shortcuts: DELETE /shortcuts deletes all, reports count, empty is a no-op', async () => {
  const a = await api('POST', '/shortcuts', { name: 'Bulk Delete A', category: 'Test' });
  const b = await api('POST', '/shortcuts', { name: 'Bulk Delete B', category: 'Test' });
  assert.equal(a.status, 201);
  assert.equal(b.status, 201);

  const before = (await api('GET', '/shortcuts')).json;
  assert.ok(before.length >= 2);

  // Shortcuts are one shared workspace list: a second signed-in user sees
  // the same shortcuts (there is no per-user ownership in the data model).
  const reg = await api('POST', '/auth/register', { name: 'Bulk Peer', email: 'bulkpeer@test.local', password: 'secret1', role: 'user' }, { noAuth: true });
  assert.equal(reg.status, 201);
  const peer = asUser(sessionOf(reg));
  const peerList = await api('GET', '/shortcuts', undefined, peer);
  assert.equal(peerList.status, 200);
  assert.equal(peerList.json.length, before.length);

  // Unauthenticated callers cannot wipe the list.
  assert.equal((await api('DELETE', '/shortcuts', undefined, { noAuth: true })).status, 401);

  const del = await api('DELETE', '/shortcuts');
  assert.equal(del.status, 200);
  assert.equal(del.env.status, true);
  assert.equal(del.env.code, 200);
  assert.equal(del.env.msg, 'success');
  assert.equal(del.json.deleted, before.length);
  assert.deepEqual((await api('GET', '/shortcuts')).json, []);
  assert.deepEqual((await api('GET', '/shortcuts', undefined, peer)).json, []);

  // Deleting an already-empty list succeeds and reports 0.
  const again = await api('DELETE', '/shortcuts');
  assert.equal(again.status, 200);
  assert.equal(again.json.deleted, 0);
});

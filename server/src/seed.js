import { uid, randomToken } from './crypto.js';
import { classify, defaultConfig } from './catalog.js';
import { PROVIDER_CATALOG, defaultProviderDoc } from './ai/providers.js';

const DAY = 86400000;
const iso = (t) => new Date(t).toISOString();

function node(id, type, label, config, x, y, note = '') {
  const n = { id, type, label, config: { ...defaultConfig(type), ...config }, note, position: { x, y } };
  n.support = classify(n);
  return n;
}
const edge = (s, t, h = null) => ({ id: `e_${s}_${t}_${h || 'x'}`, source: s, target: t, sourceHandle: h, label: h || undefined });

/** Deterministic pseudo-random so demo charts are stable. */
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

export async function seedIfNeeded(store, { seedDemo }) {
  const meta = (await store.getDoc('meta')) || {};
  // Providers + settings always exist
  const existing = await store.list('providers');
  for (const p of PROVIDER_CATALOG) {
    if (!existing.find((x) => x.id === p.id)) await store.insert('providers', defaultProviderDoc(p));
  }
  if (!(await store.getDoc('settings'))) {
    await store.setDoc('settings', {
      theme: 'dark',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      defaultProvider: '',
      liveAIInDemo: false,
      displayName: 'Admin',
    });
  }
  if (!meta.hookToken) {
    meta.hookToken = randomToken(24);
    await store.setDoc('meta', meta);
  }
  if (meta.seeded || !seedDemo) return;

  const now = Date.now();
  const r = rng(42);

  const shortcuts = [
    ['Morning Briefing', 'Daily', true, 'Reads today\'s calendar and weather aloud.', 'active', 2],
    ['Log Water', 'Health', true, 'Adds 250 ml to the Health app.', 'active', 5],
    ['Focus: Deep Work', 'Focus', false, 'Turns on a Focus mode and starts a timer.', 'active', 9],
    ['Send ETA', 'Travel', false, 'Texts an ETA to a chosen contact.', 'inactive', 21],
    ['Scan to Notes', 'Productivity', true, 'Scans a document into Notes.', 'active', 1],
    ['Share Clipboard to Hub', 'Productivity', false, 'Posts clipboard text to this dashboard webhook.', 'active', 3],
  ].map(([name, category, favorite, description, status, d]) => ({
    id: uid(),
    name,
    category,
    favorite,
    description,
    status,
    inputTemplate: '',
    runCount: Math.floor(r() * 40) + 3,
    lastUsedAt: iso(now - d * DAY - Math.floor(r() * DAY)),
    createdAt: iso(now - 30 * DAY),
    updatedAt: iso(now - d * DAY),
    source: 'demo',
  }));
  for (const s of shortcuts) await store.insert('shortcuts', s);

  const wfMorning = {
    id: uid(),
    name: 'Morning briefing',
    description: 'Every morning: fetch calendar, summarize with AI, notify.',
    status: 'active',
    nodes: [
      node('t', 'trigger', 'Every day 07:00', { triggerKind: 'schedule', schedule: 'every day 07:00' }, 40, 60),
      node('h', 'http', 'Fetch calendar', { method: 'GET', url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events' }, 340, 60),
      node('a', 'ai', 'Summarize day', { prompt: 'Summarize today\'s events as a short prioritized plan.' }, 640, 60),
      node('n', 'notification', 'Send briefing', { title: 'Your day', message: '{{summary}}', channel: 'shortcut' }, 940, 60),
    ],
    edges: [edge('t', 'h'), edge('h', 'a'), edge('a', 'n')],
  };
  const wfBattery = {
    id: uid(),
    name: 'Low battery reminder',
    description: 'iOS Personal Automation (battery < 20%) calls the webhook; we remind you to enable Low Power Mode.',
    status: 'draft',
    nodes: [
      node('t', 'trigger', 'Battery below 20%', { triggerKind: 'device-event', event: 'Battery level falls below 20%' }, 40, 60, 'Needs an iOS Personal Automation.'),
      node('n', 'notification', 'Remind: Low Power Mode', { title: 'Battery low', message: 'Enable Low Power Mode.', channel: 'shortcut' }, 340, 60),
    ],
    edges: [edge('t', 'n')],
  };
  const wfClip = {
    id: uid(),
    name: 'Clipboard summarizer',
    description: 'A Shortcut posts clipboard text; AI summarizes; result is shown in-app.',
    status: 'active',
    nodes: [
      node('t', 'trigger', 'Shortcut webhook', { triggerKind: 'webhook' }, 40, 60),
      node('c', 'condition', 'Text longer than 200 chars?', { expression: 'length(input) > 200', demoOutcome: 'true' }, 340, 60),
      node('a', 'ai', 'Summarize', { prompt: 'Summarize in 3 bullets.' }, 660, 0),
      node('o', 'output', 'Show in app', { destination: 'in-app' }, 960, 60),
    ],
    edges: [edge('t', 'c'), edge('c', 'a', 'true'), edge('c', 'o', 'false'), edge('a', 'o')],
  };
  const workflows = [wfMorning, wfBattery, wfClip].map((w, i) => ({
    ...w,
    createdAt: iso(now - (20 - i * 5) * DAY),
    updatedAt: iso(now - (3 - i) * DAY),
    generatedBy: 'seed',
    source: 'demo',
  }));
  for (const w of workflows) await store.insert('workflows', w);

  // 30 days of demo executions + AI usage
  for (let d = 29; d >= 0; d--) {
    const runs = Math.floor(r() * 4);
    for (let k = 0; k < runs; k++) {
      const wf = workflows[Math.floor(r() * workflows.length)];
      const start = now - d * DAY - Math.floor(r() * 12 * 3600000);
      const failed = r() < 0.15;
      await store.insert('executions', {
        id: uid(),
        workflowId: wf.id,
        workflowName: wf.name,
        startedAt: iso(start),
        durationMs: 400 + Math.floor(r() * 2500),
        status: failed ? 'failed' : 'success',
        mode: 'demo',
        trigger: 'seed',
        steps: [],
        error: failed ? 'Demo: simulated failure' : '',
        result: failed ? '' : 'Demo run (seed data)',
        source: 'demo',
      });
    }
    const ai = Math.floor(r() * 9);
    for (let k = 0; k < ai; k++) {
      await store.insert('usage', { id: uid(), ts: iso(now - d * DAY - Math.floor(r() * 20 * 3600000)), providerId: 'demo', kind: 'chat', ok: true, source: 'demo' });
    }
    const sc = Math.floor(r() * 3);
    for (let k = 0; k < sc; k++) {
      const s = shortcuts[Math.floor(r() * shortcuts.length)];
      await store.insert('activities', { id: uid(), ts: iso(now - d * DAY - Math.floor(r() * 20 * 3600000)), type: 'shortcut.run', message: `Launched shortcut "${s.name}"`, meta: { shortcutId: s.id, name: s.name }, source: 'demo' });
    }
  }
  await store.insert('activities', { id: uid(), ts: iso(now - 3600000), type: 'system', message: 'Demo data was loaded (clear it in Settings > Data Management)', meta: {}, source: 'demo' });

  await store.insert('conversations', {
    id: uid(),
    title: 'Demo: How do I trigger on low battery?',
    providerId: '',
    createdAt: iso(now - 2 * DAY),
    updatedAt: iso(now - 2 * DAY),
    source: 'demo',
    messages: [
      { role: 'user', content: 'How do I get a reminder when my battery is under 20%?', ts: iso(now - 2 * DAY) },
      { role: 'assistant', content: 'A website cannot watch the battery. Create a Personal Automation in the Shortcuts app (Battery Level) that calls this dashboard\'s webhook, then build the reminder in AI Action Composer.', ts: iso(now - 2 * DAY) },
    ],
  });

  meta.seeded = true;
  await store.setDoc('meta', meta);
}

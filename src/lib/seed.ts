import type {
  Activity, Conversation, Execution, Note, Shortcut, Task, TriggerRule, Usage, WFEdge, WFNode, WidgetConfig, Workflow,
} from './types';
import { classify, defaultConfig } from './catalog';
import { PROVIDER_CATALOG, defaultProviderDoc } from './ai/providerCatalog';
import { uid, randomToken } from './utils';

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString();

function node(id: string, type: WFNode['type'], label: string, config: Record<string, any>, x: number, y: number, note = ''): WFNode {
  const n: WFNode = { id, type, label, config: { ...defaultConfig(type), ...config }, note, position: { x, y } };
  n.support = classify(n);
  return n;
}
const edge = (s: string, t: string, h: string | null = null): WFEdge => ({ id: `e_${s}_${t}_${h || 'x'}`, source: s, target: t, sourceHandle: h, label: h || undefined });

/** Deterministic pseudo-random so demo charts are stable. */
function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
}

export const DEFAULT_WIDGETS: WidgetConfig[] = [
  { id: 'w-clock', type: 'clock', size: 'sm', visible: true, order: 0 },
  { id: 'w-weather', type: 'weather', size: 'sm', visible: true, order: 1 },
  { id: 'w-tasks', type: 'tasks', size: 'md', visible: true, order: 2 },
  { id: 'w-activity', type: 'activity', size: 'md', visible: true, order: 3 },
  { id: 'w-shortcuts', type: 'shortcuts', size: 'md', visible: true, order: 4 },
  { id: 'w-notes', type: 'notes', size: 'md', visible: true, order: 5 },
  { id: 'w-quick', type: 'quick', size: 'md', visible: true, order: 6 },
];

export interface SeedData {
  shortcuts: Shortcut[];
  workflows: Workflow[];
  executions: Execution[];
  activities: Activity[];
  usage: Usage[];
  conversations: Conversation[];
  triggers: TriggerRule[];
  notes: Note[];
  tasks: Task[];
  widgets: WidgetConfig[];
  providers: Record<string, ReturnType<typeof defaultProviderDoc>>;
  runToken: string;
}

export function buildSeed(): SeedData {
  const now = Date.now();
  const r = rng(42);
  const at = iso(now);

  const shortcuts: Shortcut[] = [
    ['Morning Briefing', 'Daily', true, "Reads today's calendar and weather aloud.", 'active', 2, ''],
    ['Log Water', 'Health', true, 'Adds 250 ml to the Health app.', 'active', 5, ''],
    ['Focus: Deep Work', 'Focus', false, 'Turns on a Focus mode and starts a timer.', 'active', 9, ''],
    ['Send ETA', 'Travel', false, 'Texts an ETA to a chosen contact.', 'inactive', 21, ''],
    ['Scan to Notes', 'Productivity', true, 'Scans a document into Notes.', 'active', 1, ''],
    ['Share Clipboard to Hub', 'Productivity', false, 'Opens this dashboard with the clipboard text ready to paste.', 'active', 3, ''],
  ].map(([name, category, favorite, description, status, d, hotkey]) => ({
    id: uid(),
    name: name as string,
    category: category as string,
    favorite: favorite as boolean,
    description: description as string,
    status: status as 'active' | 'inactive',
    inputTemplate: '',
    hotkey: hotkey as string,
    runCount: Math.floor(r() * 40) + 3,
    lastUsedAt: iso(now - (d as number) * DAY - Math.floor(r() * DAY)),
    createdAt: iso(now - 30 * DAY),
    updatedAt: iso(now - (d as number) * DAY),
    source: 'demo' as const,
  }));

  const wfMorning: Workflow = {
    id: uid(),
    name: 'Morning briefing',
    description: 'Every morning: fetch calendar, summarize with AI, notify.',
    status: 'active',
    nodes: [
      node('t', 'trigger', 'Every day 07:00', { triggerKind: 'schedule', schedule: 'every day 07:00' }, 40, 60),
      node('h', 'http', 'Fetch calendar', { method: 'GET', url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events' }, 340, 60),
      node('a', 'ai', 'Summarize day', { prompt: "Summarize today's events as a short prioritized plan." }, 640, 60),
      node('n', 'notification', 'Send briefing', { title: 'Your day', message: '{{summary}}', channel: 'shortcut' }, 940, 60),
    ],
    edges: [edge('t', 'h'), edge('h', 'a'), edge('a', 'n')],
    createdAt: iso(now - 20 * DAY),
    updatedAt: iso(now - 3 * DAY),
    generatedBy: 'seed',
    source: 'demo',
  };
  const wfBattery: Workflow = {
    id: uid(),
    name: 'Low battery reminder',
    description: 'iOS Personal Automation (battery < 20%) opens the trigger URL; we remind you to enable Low Power Mode.',
    status: 'draft',
    nodes: [
      node('t', 'trigger', 'Battery below 20%', { triggerKind: 'device-event', event: 'Battery level falls below 20%' }, 40, 60, 'Needs an iOS Personal Automation.'),
      node('n', 'notification', 'Remind: Low Power Mode', { title: 'Battery low', message: 'Enable Low Power Mode.', channel: 'shortcut' }, 340, 60),
    ],
    edges: [edge('t', 'n')],
    createdAt: iso(now - 15 * DAY),
    updatedAt: iso(now - 2 * DAY),
    generatedBy: 'seed',
    source: 'demo',
  };
  const wfClip: Workflow = {
    id: uid(),
    name: 'Clipboard summarizer',
    description: 'A Shortcut opens the trigger URL with text; AI summarizes; result is shown in-app.',
    status: 'active',
    nodes: [
      node('t', 'trigger', 'Shortcut opens the app', { triggerKind: 'shortcut' }, 40, 60),
      node('c', 'condition', 'Text longer than 200 chars?', { expression: 'length(input) > 200', demoOutcome: 'true' }, 340, 60),
      node('a', 'ai', 'Summarize', { prompt: 'Summarize in 3 bullets.' }, 660, 0),
      node('o', 'output', 'Show in app', { destination: 'in-app' }, 960, 60),
    ],
    edges: [edge('t', 'c'), edge('c', 'a', 'true'), edge('c', 'o', 'false'), edge('a', 'o')],
    createdAt: iso(now - 10 * DAY),
    updatedAt: iso(now - 1 * DAY),
    generatedBy: 'seed',
    source: 'demo',
  };
  const workflows = [wfMorning, wfBattery, wfClip];

  const executions: Execution[] = [];
  const usage: Usage[] = [];
  const activities: Activity[] = [];

  for (let d = 29; d >= 0; d--) {
    const runs = Math.floor(r() * 4);
    for (let k = 0; k < runs; k++) {
      const wf = workflows[Math.floor(r() * workflows.length)];
      const start = now - d * DAY - Math.floor(r() * 12 * 3600000);
      const failed = r() < 0.15;
      executions.push({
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
      usage.push({ id: uid(), ts: iso(now - d * DAY - Math.floor(r() * 20 * 3600000)), providerId: 'demo', kind: 'chat', ok: true, source: 'demo' });
    }
    const sc = Math.floor(r() * 3);
    for (let k = 0; k < sc; k++) {
      const s = shortcuts[Math.floor(r() * shortcuts.length)];
      activities.push({ id: uid(), ts: iso(now - d * DAY - Math.floor(r() * 20 * 3600000)), type: 'shortcut.run', message: `Launched shortcut "${s.name}"`, meta: { shortcutId: s.id, name: s.name }, source: 'demo' });
    }
  }
  activities.push({ id: uid(), ts: iso(now - 3600000), type: 'system', message: 'Demo data was loaded (clear it in Settings > Data management)', meta: {}, source: 'demo' });

  const conversations: Conversation[] = [{
    id: uid(),
    title: 'Demo: How do I trigger on low battery?',
    providerId: '',
    createdAt: iso(now - 2 * DAY),
    updatedAt: iso(now - 2 * DAY),
    source: 'demo',
    messages: [
      { role: 'user', content: 'How do I get a reminder when my battery is under 20%?', ts: iso(now - 2 * DAY) },
      { role: 'assistant', content: "A website cannot watch the battery. Create a Personal Automation in the Shortcuts app (Battery Level) that opens this dashboard's trigger URL, then build the reminder in AI Action Composer.", ts: iso(now - 2 * DAY) },
    ],
  }];

  const notes: Note[] = [
    { id: uid(), title: 'Demo: Shortcut ideas', body: 'Ideas to try on the iPhone:\n\n- Morning briefing that reads the calendar\n- Water logging reminder at 15:00\n- Share clipboard text to this dashboard', tags: ['demo', 'ideas'], pinned: true, createdAt: iso(now - 6 * DAY), updatedAt: iso(now - 2 * DAY), source: 'demo' },
    { id: uid(), title: 'Demo: iOS automation limits', body: 'A website cannot read the battery continuously, toggle Wi-Fi, read notifications, run in the background, or install Shortcuts without confirmation.\n\nUse a Personal Automation that opens this app with the trigger URL for device events.', tags: ['demo', 'ios'], pinned: false, createdAt: iso(now - 4 * DAY), updatedAt: iso(now - 4 * DAY), source: 'demo' },
    { id: uid(), title: 'Demo: Weekly review', body: 'Review automations, remove ones you no longer use, and check the activity log for failures.', tags: ['demo', 'review'], pinned: false, createdAt: iso(now - 9 * DAY), updatedAt: iso(now - 9 * DAY), source: 'demo' },
  ];

  const tasks: Task[] = [
    { id: uid(), title: 'Demo: Review automation history', notes: 'Look for failed runs and fix the workflow.', category: 'Maintenance', priority: 'medium', status: 'todo', dueAt: iso(now + 2 * DAY), createdAt: iso(now - 5 * DAY), updatedAt: iso(now - 5 * DAY), completedAt: null, source: 'demo' },
    { id: uid(), title: 'Demo: Create Morning Briefing shortcut', notes: 'Add the Shortcut on the iPhone, then open it from My Shortcuts.', category: 'Automation', priority: 'high', status: 'doing', dueAt: iso(now + 1 * DAY), createdAt: iso(now - 4 * DAY), updatedAt: iso(now - 1 * DAY), completedAt: null, source: 'demo' },
    { id: uid(), title: 'Demo: Export a backup', notes: 'Settings > Data management > Export all data.', category: 'Backup', priority: 'low', status: 'done', dueAt: iso(now - 3 * DAY), createdAt: iso(now - 12 * DAY), updatedAt: iso(now - 3 * DAY), completedAt: iso(now - 3 * DAY), source: 'demo' },
    { id: uid(), title: 'Demo: Test the low battery workflow', notes: 'Use Test workflow in the Studio; it is a demo run.', category: 'Automation', priority: 'medium', status: 'done', dueAt: iso(now - 8 * DAY), createdAt: iso(now - 14 * DAY), updatedAt: iso(now - 8 * DAY), completedAt: iso(now - 8 * DAY), source: 'demo' },
    { id: uid(), title: 'Demo: Clean up demo data', notes: 'Settings > Data management > Remove demo data when you are ready.', category: 'Maintenance', priority: 'low', status: 'done', dueAt: iso(now - 14 * DAY), createdAt: iso(now - 20 * DAY), updatedAt: iso(now - 14 * DAY), completedAt: iso(now - 14 * DAY), source: 'demo' },
  ];

  const triggers: TriggerRule[] = [
    {
      id: uid(),
      name: 'Demo: Morning briefing at 07:00',
      workflowId: wfMorning.id,
      kind: 'schedule',
      enabled: false,
      schedule: { type: 'daily', time: '07:00', everyMinutes: 60, at: '' },
      event: '',
      lastRunAt: null,
      lastStatus: null,
      lastError: '',
      runCount: 0,
      createdAt: iso(now - 20 * DAY),
      updatedAt: iso(now - 20 * DAY),
      source: 'demo',
    },
    {
      id: uid(),
      name: 'Demo: Low battery device event',
      workflowId: wfBattery.id,
      kind: 'device-event',
      enabled: false,
      schedule: { type: 'daily', time: '07:00', everyMinutes: 60, at: '' },
      event: 'Battery level falls below 20%',
      lastRunAt: null,
      lastStatus: null,
      lastError: '',
      runCount: 0,
      createdAt: iso(now - 15 * DAY),
      updatedAt: iso(now - 15 * DAY),
      source: 'demo',
    },
  ];

  const providers: SeedData['providers'] = {};
  for (const p of PROVIDER_CATALOG) providers[p.id] = defaultProviderDoc(p, at);

  return {
    shortcuts, workflows, executions, activities, usage, conversations,
    triggers, notes, tasks, widgets: DEFAULT_WIDGETS.map((w) => ({ ...w })),
    providers, runToken: randomToken(20),
  };
}

import { z } from 'zod';
import { complete } from './providers.js';
import { NODE_TYPES, TRIGGER_KINDS, classify, defaultConfig, SUPPORT_LABELS } from '../catalog.js';
import { uid } from '../crypto.js';

/* ------------------------------------------------------------------ */
/* Schema (structured output validated with zod)                       */
/* ------------------------------------------------------------------ */
const RawNode = z.object({
  id: z.string().max(60).optional(),
  type: z.enum(NODE_TYPES),
  label: z.string().min(1).max(80),
  config: z.record(z.any()).optional().default({}),
  note: z.string().max(400).optional().default(''),
});
const RawEdge = z.object({
  source: z.string(),
  target: z.string(),
  sourceHandle: z.enum(['true', 'false']).optional().nullable(),
});
export const RawPlan = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional().default(''),
  nodes: z.array(RawNode).min(1).max(30),
  edges: z.array(RawEdge).max(60).optional().default([]),
});

export const SYSTEM_PROMPT = `You are the planner of "iPhone Smart Hub", a web dashboard (Safari/PWA) that helps a user design automations for their iPhone.
Convert the user's request (any language) into a workflow graph and answer with ONE JSON object only (no markdown).

JSON shape:
{"name": string, "description": string,
 "nodes":[{"id": "n1", "type": <type>, "label": string, "config": object, "note": string}],
 "edges":[{"source":"n1","target":"n2","sourceHandle":"true"|"false" (only for edges leaving a condition node)}]}

Node types and their config keys:
- trigger: {"triggerKind": "manual"|"schedule"|"shortcut"|"webhook"|"device-event", "schedule": "e.g. every day 07:00", "event": "e.g. Battery level falls below 20%"}
- condition: {"expression": string, "demoOutcome": "true"|"false"}
- ai: {"prompt": string}                      (LLM processing: summarize, translate, extract...)
- shortcut: {"shortcutName": string, "input": string}   (runs an Apple Shortcut via URL scheme; user must have it installed)
- http: {"method":"GET"|"POST"|"PUT"|"DELETE","url": string,"body": string}   (API call)
- web: {"url": string}                       (open a web page)
- notification: {"title": string, "message": string, "channel": "shortcut"|"in-app"}
- data: {"operation":"extract"|"format"|"merge"|"filter","expression": string}
- delay: {"seconds": number}
- output: {"destination":"in-app"|"clipboard"|"share"}
- unsupported: {"reason": string, "alternative": string}

HARD RULES about iOS / web limits. Never pretend otherwise:
- A website/PWA CANNOT read the battery continuously, toggle Wi-Fi/Bluetooth, read notifications, run in the background, read the clipboard in the background, control other apps, or install Shortcuts without user confirmation.
- Device events (battery level, arriving home, charger connected, time of day on-device) can only be triggered by an iOS Shortcuts "Personal Automation" that then calls this app's webhook -> use trigger with triggerKind "device-event" and put the exact event in config.event.
- Anything iOS cannot do from a web app and has no Shortcuts equivalent -> use type "unsupported" with a clear reason and alternative.
- Use "shortcut" nodes for things that must run on the phone (Set Wi-Fi, Low Power Mode, etc.) and say in note that the user must create/install that Shortcut.
- Start with exactly one trigger node. Keep the graph small (2-8 nodes). Labels short. Reply in the same language as the user for labels/notes.`;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function extractJson(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return JSON.parse(t);
}

/** Layout nodes left->right by graph depth. */
function layout(nodes, edges) {
  const incoming = new Map(nodes.map((n) => [n.id, 0]));
  edges.forEach((e) => incoming.set(e.target, (incoming.get(e.target) || 0) + 1));
  const level = new Map();
  const queue = nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
  queue.forEach((id) => level.set(id, 0));
  while (queue.length) {
    const id = queue.shift();
    for (const e of edges.filter((x) => x.source === id)) {
      const l = (level.get(id) || 0) + 1;
      if (!level.has(e.target) || level.get(e.target) < l) {
        if (l <= nodes.length) {
          level.set(e.target, l);
          queue.push(e.target);
        }
      }
    }
  }
  const rows = new Map();
  for (const n of nodes) {
    const l = level.get(n.id) ?? 0;
    const row = rows.get(l) || 0;
    rows.set(l, row + 1);
    n.position = { x: 40 + l * 300, y: 60 + row * 170 };
  }
  return nodes;
}

/** Validate/normalize a raw plan into a workflow document body (without persistence fields). */
export function normalizePlan(raw) {
  const plan = RawPlan.parse(raw);
  const idMap = new Map();
  const nodes = plan.nodes.map((n, i) => {
    const id = uid().slice(0, 8);
    idMap.set(n.id || `n${i + 1}`, id);
    const config = { ...defaultConfig(n.type), ...n.config };
    if (n.type === 'trigger' && !TRIGGER_KINDS.includes(config.triggerKind)) config.triggerKind = 'manual';
    const node = { id, type: n.type, label: n.label, config, note: n.note || '', position: { x: 0, y: 0 } };
    node.support = classify(node);
    return node;
  });
  // ensure a trigger is first
  const ti = nodes.findIndex((n) => n.type === 'trigger');
  if (ti > 0) nodes.unshift(...nodes.splice(ti, 1));
  if (ti < 0) {
    const t = { id: uid().slice(0, 8), type: 'trigger', label: 'Manual start', config: defaultConfig('trigger'), note: '', position: { x: 0, y: 0 } };
    t.support = classify(t);
    nodes.unshift(t);
  }
  let edges = plan.edges
    .map((e) => ({ source: idMap.get(e.source), target: idMap.get(e.target), sourceHandle: e.sourceHandle || null }))
    .filter((e) => e.source && e.target && e.source !== e.target);
  if (edges.length === 0 && nodes.length > 1) {
    edges = nodes.slice(1).map((n, i) => ({ source: nodes[i].id, target: n.id, sourceHandle: null }));
  }
  edges = edges.map((e) => ({
    id: `e_${e.source}_${e.target}_${e.sourceHandle || 'x'}`,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle,
    label: e.sourceHandle || undefined,
  }));
  layout(nodes, edges);
  return { name: plan.name, description: plan.description, nodes, edges };
}

/** Feasibility summary + deployment guide (step 5 and step 10 of the composer pipeline). */
export function analyze(wf, hookUrl = '<APP_URL>/api/hooks/<WORKFLOW_ID>') {
  const counts = {};
  for (const n of wf.nodes) counts[n.support] = (counts[n.support] || 0) + 1;
  const unsupported = wf.nodes.filter((n) => n.support === 'unsupported').map((n) => ({ id: n.id, label: n.label, reason: n.config?.reason || '' }));
  const steps = [];
  const trig = wf.nodes.find((n) => n.type === 'trigger');
  const kind = trig?.config?.triggerKind;
  if (kind === 'device-event') {
    steps.push(
      `Open the Shortcuts app on your iPhone > Automation > New Automation and choose the trigger: ${trig.config.event || 'your device event'}.`,
      `Add the action "Get Contents of URL": POST to ${hookUrl} with header x-hook-token = your hook token (Settings > Security).`,
      'Turn off "Ask Before Running" if you want it to run unattended (iOS may still ask for some triggers).',
    );
  } else if (kind === 'schedule') {
    steps.push(
      `A server scheduler is not built into Phase 1. Either create a Time of Day Personal Automation in Shortcuts that POSTs to ${hookUrl}, or schedule the same webhook from n8n / cron (${trig.config.schedule || 'your schedule'}).`,
    );
  } else if (kind === 'shortcut' || kind === 'webhook') {
    steps.push(`Run this workflow by calling ${hookUrl} (header x-hook-token) from the "Get Contents of URL" action in your Shortcut.`);
  } else {
    steps.push('Use "Test workflow" in the dashboard (demo execution) to preview the flow.');
  }
  for (const n of wf.nodes.filter((x) => x.type === 'shortcut')) {
    steps.push(
      `Create (or import) a Shortcut named "${n.config.shortcutName || n.label}" on the iPhone. The app can only open it through shortcuts://run-shortcut?name=…; iOS asks for confirmation and the web cannot install it for you.`,
    );
  }
  if (wf.nodes.some((n) => n.type === 'ai')) steps.push('AI steps need a provider with a valid API key (AI Integrations).');
  if (wf.nodes.some((n) => n.type === 'http')) steps.push('HTTP/API steps are simulated in Phase 1 demo execution. Real calls need n8n/webhook wiring (Phase 2).');
  if (unsupported.length) steps.push(`${unsupported.length} step(s) are marked Unsupported and are skipped; see their alternatives.`);
  return {
    counts,
    countsLabeled: Object.fromEntries(Object.entries(counts).map(([k, v]) => [SUPPORT_LABELS[k], v])),
    unsupported,
    deployment: steps,
  };
}

/* ------------------------------------------------------------------ */
/* Offline rule-based planner (used when no AI provider is available)  */
/* ------------------------------------------------------------------ */
export function offlinePlan(prompt) {
  const p = prompt.toLowerCase();
  const raw = [];
  const add = (type, label, config = {}, note = '') => {
    const id = `n${raw.length + 1}`;
    raw.push({ id, type, label, config, note });
    return id;
  };

  // Trigger
  const pct = p.match(/(\d{1,3})\s*%/);
  const time = p.match(/(\d{1,2})(?::(\d{2}))?\s*(h|giờ|am|pm)\b/);
  const hhmm = time ? `${String(time[1]).padStart(2, '0')}:${time[2] || '00'}` : '';
  if (/(pin|battery|sạc|charger)/.test(p)) {
    add(
      'trigger',
      pct ? `Battery below ${pct[1]}%` : 'Battery event',
      { triggerKind: 'device-event', event: pct ? `Battery level falls below ${pct[1]}%` : 'Battery event' },
      'The browser cannot watch the battery. Create an iOS Personal Automation (Battery Level) that calls this app.',
    );
  } else if (/(khi tôi chạy|when i run|chạy shortcut|run (the )?shortcut)/.test(p)) {
    add('trigger', 'Shortcut run', { triggerKind: 'shortcut' }, 'Your Shortcut calls this workflow through the webhook.');
  } else if (/(mỗi sáng|mỗi ngày|hằng ngày|hàng ngày|every (morning|day)|daily|mỗi tối|every evening)/.test(p) || hhmm) {
    add('trigger', `Daily ${hhmm || '07:00'}`, { triggerKind: 'schedule', schedule: `every day ${hhmm || '07:00'}` }, 'Needs a scheduler (iOS Time of Day automation or n8n/cron).');
  } else {
    add('trigger', 'Manual start', { triggerKind: 'manual' });
  }

  if (/(^|\s)(nếu|if)\s/.test(p) && !/(pin|battery)/.test(p)) {
    add('condition', 'Check condition', { expression: prompt.slice(0, 120), demoOutcome: 'true' });
  }
  if (/(lịch|calendar)/.test(p)) {
    add('http', 'Fetch calendar events', { method: 'GET', url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events' }, 'Requires Google OAuth (API Required).');
  }
  if (/(bật|tắt|turn (on|off)|toggle|enable|disable).*(wi-?fi|bluetooth|airplane|máy bay)/.test(p)) {
    add(
      'unsupported',
      'Toggle Wi-Fi / Bluetooth',
      { reason: 'A web app cannot switch Wi-Fi or Bluetooth.', alternative: 'Use an Apple Shortcut with the "Set Wi-Fi" action, run by a Personal Automation.' },
      'Marked unsupported on purpose.',
    );
  }
  if (/(tổng hợp|tóm tắt|summar|phân tích|analy[sz]e|báo cáo|report)/.test(p)) {
    add('ai', 'Summarize', { prompt: 'Summarize the incoming data into a short, prioritized report.' });
  }
  if (/(dịch|translat)/.test(p)) add('ai', 'Translate', { prompt: 'Translate the input to the requested language.' });
  if (/(tiết kiệm pin|low power)/.test(p) && !/(nhắc|remind)/.test(p)) {
    add('shortcut', 'Enable Low Power Mode', { shortcutName: 'Low Power Mode', input: '' }, 'Create a Shortcut with "Set Low Power Mode". iOS asks for confirmation.');
  }
  if (/(nhắc|thông báo|remind|notify|alert|gửi|send)/.test(p) || raw.length === 1) {
    add('notification', 'Notify me', { title: 'iPhone Smart Hub', message: prompt.slice(0, 140), channel: 'shortcut' }, 'Delivered through a Shortcut "Show Notification" action.');
  }
  if (raw.length < 3 && !raw.some((n) => n.type === 'ai')) {
    raw.splice(1, 0, { id: 'nx', type: 'ai', label: 'Process request', config: { prompt }, note: '' });
  }
  return { name: prompt.length > 60 ? prompt.slice(0, 57) + '…' : prompt, description: `Generated from: ${prompt}`, nodes: raw, edges: [] };
}

/* ------------------------------------------------------------------ */
/* Public entry: generate                                              */
/* ------------------------------------------------------------------ */
export async function generateWorkflow(prompt, runtime) {
  if (runtime) {
    let lastErr;
    let userMsg = prompt;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await complete(runtime, { system: SYSTEM_PROMPT, messages: [{ role: 'user', content: userMsg }], json: true, maxTokens: 2500 });
        const wf = normalizePlan(extractJson(text));
        return { workflow: wf, generatedBy: `ai:${runtime.id}:${runtime.model}` };
      } catch (e) {
        lastErr = e;
        if (e instanceof SyntaxError || e instanceof z.ZodError) {
          userMsg = `${prompt}\n\n(Your previous answer was not valid JSON for the required schema. Reply with ONLY the JSON object.)`;
          continue;
        }
        throw e; // network/auth errors: surface to the caller
      }
    }
    throw new Error(`AI returned an invalid workflow: ${lastErr?.message || 'unknown error'}`);
  }
  return { workflow: normalizePlan(offlinePlan(prompt)), generatedBy: 'offline-rules' };
}

/* ------------------------------------------------------------------ */
/* Shortcut generation (name, category, description, status, input)   */
/* ------------------------------------------------------------------ */
const SHORTCUT_SYSTEM = `You are an assistant for "iPhone Smart Hub". Convert the user's request into ONE JSON object only (no markdown, no prose) describing an Apple Shortcut entry for a dashboard catalogue.

JSON shape:
{"name": string, "category": string, "description": string, "status": "active"|"inactive", "inputTemplate": string}

- name: the Shortcut name exactly as it appears (or should appear) in the iPhone Shortcuts app, max 80 chars.
- category: one of "General", "Home", "Travel", "Work", "Health", "Finance", "Media", "Settings", "Automation", max 40 chars.
- description: what the Shortcut does, max 300 chars.
- status: "active" or "inactive".
- inputTemplate: optional text sent when the shortcut runs, max 1000 chars; empty string if none.

Reply in the same language as the user. Output ONLY the JSON object.`;

/** Offline rule-based shortcut suggestion (no AI provider). */
function offlineShortcut(prompt) {
  const p = prompt.toLowerCase();
  let name = prompt.trim().slice(0, 80) || 'New Shortcut';
  if (!/^[A-ZÀÁÂÃĐÈÉÊÌÍÒÓÔÕÙÚĂĐĨŨƠƯÂÊÔ]/i.test(name)) name = name.charAt(0).toUpperCase() + name.slice(1);
  let category = 'General';
  for (const [kw, cat] of [['máy casa|smart home|đèn|điều hòa|quạt', 'Home'], ['du lịch|travel|máy bay|khách sạn', 'Travel'], ['công việc|work|công|làm', 'Work'], ['sức khỏe|health|tap|gym|đi bộ|đạp xe', 'Health'], ['tiền|finance|chi tiêu|tiết kiệm', 'Finance'], ['nhạc|media|video|youtube|spotify', 'Media'], ['cài đặt|setting|wifi|bluetooth|pin|màn hình', 'Settings'], ['tự động|automation|shortcut|tự động hóa', 'Automation']]) {
    if (new RegExp(kw, 'i').test(p)) { category = cat; break; }
  }
  let status = 'active';
  let inputTemplate = '';
  if (/nhập|nhập liệu|input|text|nội dung|thông tin/i.test(p)) inputTemplate = '';
  return { name, category, description: prompt.trim().slice(0, 300) || 'A shortcut created from your request.', status, inputTemplate };
}

export async function generateShortcut(prompt, runtime) {
  if (runtime) {
    let lastErr;
    let userMsg = prompt;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await complete(runtime, { system: SHORTCUT_SYSTEM, messages: [{ role: 'user', content: userMsg }], json: true, maxTokens: 800 });
        const data = extractJson(text);
        return {
          shortcut: {
            name: String(data.name || '').trim().slice(0, 80) || 'New Shortcut',
            category: String(data.category || 'General').trim().slice(0, 40) || 'General',
            description: String(data.description || '').slice(0, 300),
            status: data.status === 'inactive' ? 'inactive' : 'active',
            inputTemplate: String(data.inputTemplate || '').slice(0, 1000),
          },
          generatedBy: `ai:${runtime.id}:${runtime.model}`,
        };
      } catch (e) {
        lastErr = e;
        if (e instanceof SyntaxError) {
          userMsg = `${prompt}\n\n(Your previous answer was not valid JSON for the required schema. Reply with ONLY the JSON object.)`;
          continue;
        }
        throw e;
      }
    }
    throw new Error(`AI returned an invalid shortcut: ${lastErr?.message || 'unknown error'}`);
  }
  return { shortcut: offlineShortcut(prompt), generatedBy: 'offline-rules' };
}


/* ------------------------------------------------------------------ */
/* Shortcut Studio action composition (ported from the client planner) */
/* ------------------------------------------------------------------ */
const ACTION_SYSTEM = `You are an assistant for "iPhone Smart Hub" Shortcut Studio. Convert the user's request into a list of action steps for a visual Shortcut editor. Answer with ONE JSON object only (no markdown, no prose).

JSON shape:
{"name": string, "description": string, "actions": [
  {"type": "shortcut_input", "name": "Shortcut Input", "config": {}, "description": "Receives input when triggered"},
  {"type": "ask_ai", "name": "Ask AI", "config": {"prompt": "...", "provider": "default"}, "description": "..."}
]}

Available action types (use exactly these): shortcut_input, ask_for_input, get_clipboard, get_current_date, get_current_location, text, combine_text, split_text, replace_text, speak_text, open_app, open_url, open_maps, open_safari, open_spotify, play_music, pause_music, next_track, previous_track, select_playlist, get_battery_level, set_brightness, set_volume, http_request, ask_ai, show_notification, set_variable, if_condition, repeat_loop, wait, comment.
Reply in the same language as the user. Output ONLY the JSON object.`;

function offlineShortcutActions(prompt) {
  const p = prompt.toLowerCase();
  const name = prompt.trim().slice(0, 80) || 'New Shortcut';
  const actions = [{ type: 'shortcut_input', name: 'Shortcut Input', config: {}, description: 'Input received by this Shortcut' }];
  if (/nói|speak|đọc|read/i.test(p)) {
    actions.push({ type: 'speak_text', name: 'Speak Text', config: { text: '{{shortcut_input}}' }, description: 'Speaks the input aloud' });
  } else if (/tóm tắt|summarize/i.test(p)) {
    actions.push({ type: 'ask_ai', name: 'Ask AI', config: { prompt: 'Tóm tắt: {{shortcut_input}}', provider: 'default' }, description: 'Summarizes the input using AI' });
    actions.push({ type: 'speak_text', name: 'Speak Text', config: { text: '{{aiResult}}' }, description: 'Speaks the AI summary' });
  } else if (/thời tiết|weather/i.test(p)) {
    actions.push({ type: 'http_request', name: 'HTTP Request', config: { method: 'GET', url: 'https://api.openweathermap.org/data/2.5/weather', body: '' }, description: 'Fetches weather data' });
    actions.push({ type: 'speak_text', name: 'Speak Text', config: { text: '{{response}}' }, description: 'Speaks the weather' });
  } else {
    actions.push({ type: 'ask_ai', name: 'Ask AI', config: { prompt, provider: 'default' }, description: 'Processes the request with AI' });
  }
  return { name, description: prompt.trim().slice(0, 300) || 'A shortcut created from your request.', actions, generatedBy: 'offline-rules', usedAI: false };
}

export async function generateShortcutActions(prompt, runtime) {
  if (runtime) {
    let lastErr;
    let userMsg = prompt;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await complete(runtime, { system: ACTION_SYSTEM, messages: [{ role: 'user', content: userMsg }], json: true, maxTokens: 1500 });
        const data = extractJson(text);
        return {
          name: String(data.name || '').trim().slice(0, 80) || 'New Shortcut',
          description: String(data.description || '').slice(0, 300),
          actions: Array.isArray(data.actions)
            ? data.actions.map((a) => ({ type: String(a.type || 'text'), name: String(a.name || 'Action'), config: a.config || {}, description: String(a.description || '') }))
            : [],
          generatedBy: `ai:${runtime.id}:${runtime.model}`,
          usedAI: true,
        };
      } catch (e) {
        lastErr = e;
        if (e instanceof SyntaxError) {
          userMsg = `${prompt}\n\n(Your previous answer was not valid JSON. Reply with ONLY the JSON object.)`;
          continue;
        }
        throw e;
      }
    }
    throw new Error(`AI returned invalid actions: ${lastErr?.message || 'unknown error'}`);
  }
  return offlineShortcutActions(prompt);
}

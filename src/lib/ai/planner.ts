import type { NodeType, WFEdge, WFNode, WorkflowDraft } from '../types';
import { NODE_META, SUPPORT, TRIGGER_KIND_VALUES, classify, defaultConfig } from '../catalog';
import { uid } from '../utils';
import { complete } from './client';
import type { ProviderRuntime } from './providerCatalog';

const NODE_TYPES = Object.keys(NODE_META) as NodeType[];

export interface RawPlan {
  name: string;
  description?: string;
  nodes: { id?: string; type: NodeType; label: string; config?: Record<string, any>; note?: string }[];
  edges?: { source: string; target: string; sourceHandle?: string | null }[];
}

export const SYSTEM_PROMPT = `You are the planner of "iPhone Smart Hub", a client-side web dashboard (Safari/PWA) that helps a user design automations for their iPhone.
Convert the user's request (any language) into a workflow graph and answer with ONE JSON object only (no markdown).

JSON shape:
{"name": string, "description": string,
 "nodes":[{"id": "n1", "type": <type>, "label": string, "config": object, "note": string}],
 "edges":[{"source":"n1","target":"n2","sourceHandle":"true"|"false" (only for edges leaving a condition node)}]}

Node types and their config keys:
- trigger: {"triggerKind": "manual"|"schedule"|"shortcut"|"webhook"|"device-event", "schedule": "e.g. every day 07:00", "event": "e.g. Battery level falls below 20%"}
- condition: {"expression": string, "demoOutcome": "true"|"false"}
- ai: {"prompt": string}
- shortcut: {"shortcutName": string, "input": string}
- http: {"method":"GET"|"POST"|"PUT"|"DELETE","url": string,"body": string}
- web: {"url": string}
- notification: {"title": string, "message": string, "channel": "shortcut"|"in-app"}
- data: {"operation":"extract"|"format"|"merge"|"filter","expression": string}
- delay: {"seconds": number}
- output: {"destination":"in-app"|"clipboard"|"share"}
- unsupported: {"reason": string, "alternative": string}

HARD RULES about iOS / web limits. Never pretend otherwise:
- A website/PWA CANNOT read the battery continuously, toggle Wi-Fi/Bluetooth, read notifications, run in the background, read the clipboard in the background, control other apps, or install Shortcuts without user confirmation.
- This build has NO server. Device events and external webhooks must open the app's trigger URL from an iOS Shortcuts Personal Automation (the user must create it). Use trigger kind "device-event" and put the exact event in config.event.
- Anything iOS cannot do from a web app and has no Shortcuts equivalent -> use type "unsupported" with a clear reason and alternative.
- Use "shortcut" nodes for things that must run on the phone (Set Wi-Fi, Low Power Mode, etc.) and say in note that the user must create/install that Shortcut.
- Start with exactly one trigger node. Keep the graph small (2-8 nodes). Labels short. Reply in the same language as the user for labels/notes.`;

function extractJson(text: string): any {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) t = t.slice(a, b + 1);
  return JSON.parse(t);
}

class PlanError extends Error {}

function validatePlan(raw: any): RawPlan {
  if (!raw || typeof raw !== 'object') throw new PlanError('The plan is not an object.');
  if (typeof raw.name !== 'string' || !raw.name.trim()) throw new PlanError('Missing workflow name.');
  if (!Array.isArray(raw.nodes) || raw.nodes.length < 1 || raw.nodes.length > 30) throw new PlanError('nodes must contain 1-30 items.');
  const nodes = raw.nodes.map((n: any, i: number) => {
    if (!n || typeof n !== 'object') throw new PlanError(`nodes[${i}] is not an object.`);
    if (!NODE_TYPES.includes(n.type)) throw new PlanError(`Unknown node type "${n.type}".`);
    if (typeof n.label !== 'string' || !n.label.trim()) throw new PlanError(`nodes[${i}] has no label.`);
    return {
      id: typeof n.id === 'string' ? n.id : undefined,
      type: n.type as NodeType,
      label: n.label.slice(0, 80),
      config: n.config && typeof n.config === 'object' && !Array.isArray(n.config) ? n.config : {},
      note: typeof n.note === 'string' ? n.note.slice(0, 400) : '',
    };
  });
  const edges = Array.isArray(raw.edges)
    ? raw.edges.slice(0, 60).filter((e: any) => e && typeof e.source === 'string' && typeof e.target === 'string').map((e: any) => ({
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle === 'true' || e.sourceHandle === 'false' ? e.sourceHandle : null,
      }))
    : [];
  return { name: raw.name.slice(0, 100), description: typeof raw.description === 'string' ? raw.description.slice(0, 500) : '', nodes, edges };
}

function layout(nodes: WFNode[], edges: WFEdge[]) {
  const incoming = new Map(nodes.map((n) => [n.id, 0]));
  edges.forEach((e) => incoming.set(e.target, (incoming.get(e.target) || 0) + 1));
  const level = new Map<string, number>();
  const queue = nodes.filter((n) => !incoming.get(n.id)).map((n) => n.id);
  queue.forEach((id) => level.set(id, 0));
  while (queue.length) {
    const id = queue.shift()!;
    for (const e of edges.filter((x) => x.source === id)) {
      const l = (level.get(id) || 0) + 1;
      if (!level.has(e.target) || level.get(e.target)! < l) {
        if (l <= nodes.length) {
          level.set(e.target, l);
          queue.push(e.target);
        }
      }
    }
  }
  const rows = new Map<number, number>();
  for (const n of nodes) {
    const l = level.get(n.id) ?? 0;
    const row = rows.get(l) || 0;
    rows.set(l, row + 1);
    n.position = { x: 40 + l * 300, y: 60 + row * 170 };
  }
}

export function normalizePlan(raw: any): WorkflowDraft {
  const plan = validatePlan(raw);
  const idMap = new Map<string, string>();
  const nodes: WFNode[] = plan.nodes.map((n, i) => {
    const id = uid().slice(0, 8);
    idMap.set(n.id || `n${i + 1}`, id);
    const config = { ...defaultConfig(n.type), ...n.config };
    if (n.type === 'trigger' && !TRIGGER_KIND_VALUES.includes(config.triggerKind)) config.triggerKind = 'manual';
    const node: WFNode = { id, type: n.type, label: n.label, config, note: n.note || '', position: { x: 0, y: 0 } };
    node.support = classify(node);
    return node;
  });
  const ti = nodes.findIndex((n) => n.type === 'trigger');
  if (ti > 0) nodes.unshift(...nodes.splice(ti, 1));
  if (ti < 0) {
    const t: WFNode = { id: uid().slice(0, 8), type: 'trigger', label: 'Manual start', config: defaultConfig('trigger'), note: '', position: { x: 0, y: 0 } };
    t.support = classify(t);
    nodes.unshift(t);
  }
  let edges: WFEdge[] = (plan.edges || [])
    .map((e) => ({ source: idMap.get(e.source), target: idMap.get(e.target), sourceHandle: e.sourceHandle || null }))
    .filter((e): e is { source: string; target: string; sourceHandle: string | null } => !!e.source && !!e.target && e.source !== e.target)
    .map((e) => ({
      id: `e_${e.source}_${e.target}_${e.sourceHandle || 'x'}`,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      label: e.sourceHandle || undefined,
    }));
  if (edges.length === 0 && nodes.length > 1) {
    edges = nodes.slice(1).map((n, i) => ({ id: `e_${nodes[i].id}_${n.id}_x`, source: nodes[i].id, target: n.id, sourceHandle: null }));
  }
  layout(nodes, edges);
  return { name: plan.name, description: plan.description || '', status: 'draft', nodes, edges };
}

/** Feasibility summary + deployment guide (client-only: uses the app trigger URL). */
export function analyze(wf: Pick<WorkflowDraft, 'nodes'>, triggerUrl = '<APP_URL>/?run=<WORKFLOW_ID>&token=<TRIGGER_TOKEN>') {
  const counts: Record<string, number> = {};
  for (const n of wf.nodes) counts[n.support || 'unsupported'] = (counts[n.support || 'unsupported'] || 0) + 1;
  const unsupported = wf.nodes.filter((n) => n.support === 'unsupported').map((n) => ({ id: n.id, label: n.label, reason: n.config?.reason || '' }));
  const steps: string[] = [];
  const trig = wf.nodes.find((n) => n.type === 'trigger');
  const kind = trig?.config?.triggerKind;
  if (kind === 'device-event') {
    steps.push(
      `Open the Shortcuts app on your iPhone > Automation > New Automation and choose: ${trig?.config?.event || 'your device event'}.`,
      `Add the action "Open URLs" and paste: ${triggerUrl}`,
      'This build has no server, so the app must be opened by the Shortcut. It then runs the workflow locally in the browser.',
      'Turn off "Ask Before Running" if iOS allows it for that trigger.',
    );
  } else if (kind === 'schedule') {
    steps.push(
      'In-app schedules run only while this dashboard is open in a tab. For unattended runs, create an iOS "Time of Day" Personal Automation that opens: ' + triggerUrl,
      `Requested schedule: ${trig?.config?.schedule || 'your schedule'}.`,
    );
  } else if (kind === 'shortcut' || kind === 'webhook') {
    steps.push(`Create a Shortcut with "Open URLs" pointing to: ${triggerUrl}. The app must open to run the workflow.`);
    steps.push('A real HTTP webhook cannot be received without a server; use the URL trigger instead.');
  } else {
    steps.push('Use "Test workflow" in the dashboard (demo execution) or "Run now" in Triggers & Rules.');
  }
  for (const n of wf.nodes.filter((x) => x.type === 'shortcut')) {
    steps.push(
      `Create (or import) a Shortcut named "${n.config.shortcutName || n.label}" on the iPhone. The app can only open it through shortcuts://run-shortcut?name=…; iOS asks for confirmation and the web cannot install it for you.`,
    );
  }
  if (wf.nodes.some((n) => n.type === 'ai')) steps.push('AI steps need a provider with a valid API key (AI Integrations). Calls go directly from this browser to the provider.');
  if (wf.nodes.some((n) => n.type === 'http')) steps.push('HTTP steps are simulated by default. Enable "Live HTTP" in the test panel to try a real browser fetch (CORS may block it).');
  if (unsupported.length) steps.push(`${unsupported.length} step(s) are marked Unsupported and are skipped; see their alternatives.`);
  return {
    counts,
    countsLabeled: Object.fromEntries(Object.entries(counts).map(([k, v]) => [SUPPORT[k as keyof typeof SUPPORT]?.label || k, v])),
    unsupported,
    deployment: steps,
  };
}

/* ---------------------- offline rule-based planner ---------------------- */

export function offlinePlan(prompt: string): RawPlan {
  const p = prompt.toLowerCase();
  const raw: RawPlan['nodes'] = [];
  const add = (type: NodeType, label: string, config: Record<string, any> = {}, note = '') => {
    const id = `n${raw.length + 1}`;
    raw.push({ id, type, label, config, note });
    return id;
  };

  const pct = p.match(/(\d{1,3})\s*%/);
  const time = p.match(/(\d{1,2})(?::(\d{2}))?\s*(h|giờ|am|pm)\b/);
  const hhmm = time ? `${String(time[1]).padStart(2, '0')}:${time[2] || '00'}` : '';
  if (/(pin|battery|sạc|charger)/.test(p)) {
    add('trigger', pct ? `Battery below ${pct[1]}%` : 'Battery event', { triggerKind: 'device-event', event: pct ? `Battery level falls below ${pct[1]}%` : 'Battery event' }, 'The browser cannot watch the battery. Create an iOS Personal Automation that opens the trigger URL.');
  } else if (/(khi tôi chạy|when i run|chạy shortcut|run (the )?shortcut)/.test(p)) {
    add('trigger', 'Shortcut opens the app', { triggerKind: 'shortcut' }, 'Your Shortcut opens the trigger URL, which runs this workflow locally.');
  } else if (/(mỗi sáng|mỗi ngày|hằng ngày|hàng ngày|every (morning|day)|daily|mỗi tối|every evening)/.test(p) || hhmm) {
    add('trigger', `Daily ${hhmm || '07:00'}`, { triggerKind: 'schedule', schedule: `every day ${hhmm || '07:00'}` }, 'Runs only while this tab is open, or create an iOS Time of Day automation that opens the trigger URL.');
  } else {
    add('trigger', 'Manual start', { triggerKind: 'manual' });
  }

  if (/(^|\s)(nếu|if)\s/.test(p) && !/(pin|battery)/.test(p)) {
    add('condition', 'Check condition', { expression: prompt.slice(0, 120), demoOutcome: 'true' });
  }
  if (/(lịch|calendar)/.test(p)) {
    add('http', 'Fetch calendar events', { method: 'GET', url: 'https://www.googleapis.com/calendar/v3/calendars/primary/events' }, 'Requires Google OAuth (API Required). CORS may block browser calls.');
  }
  if (/(bật|tắt|turn (on|off)|toggle|enable|disable).*(wi-?fi|bluetooth|airplane|máy bay)/.test(p)) {
    add('unsupported', 'Toggle Wi-Fi / Bluetooth', { reason: 'A web app cannot switch Wi-Fi or Bluetooth.', alternative: 'Use an Apple Shortcut with the "Set Wi-Fi" action, run by a Personal Automation.' }, 'Marked unsupported on purpose.');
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

/* ------------------------------- public -------------------------------- */

export async function generateWorkflow(prompt: string, runtime: ProviderRuntime | null): Promise<{ workflow: WorkflowDraft; generatedBy: string }> {
  if (runtime) {
    let lastErr: any;
    let userMsg = prompt;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await complete(runtime, { system: SYSTEM_PROMPT, messages: [{ role: 'user', content: userMsg }], json: true, maxTokens: 2500 });
        const wf = normalizePlan(extractJson(text));
        return { workflow: wf, generatedBy: `ai:${runtime.id}:${runtime.model}` };
      } catch (e: any) {
        lastErr = e;
        if (e instanceof SyntaxError || e instanceof PlanError) {
          userMsg = `${prompt}\n\n(Your previous answer was not valid JSON for the required schema. Reply with ONLY the JSON object.)`;
          continue;
        }
        throw e;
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
function offlineShortcut(prompt: string): { name: string; category: string; description: string; status: 'active' | 'inactive'; inputTemplate: string } {
  const p = prompt.toLowerCase();
  let name = prompt.trim().slice(0, 80) || 'New Shortcut';
  if (name.length && !/^[A-ZÀÁÂÃĐÈÉÊÌÍÒÓÔÕÙÚĂĐĨŨƠƯÂÊÔ]/i.test(name)) name = name.charAt(0).toUpperCase() + name.slice(1);
  let category = 'General';
  for (const [kw, cat] of [['máy casa|smart home|đèn|điều hòa|quạt', 'Home'], ['du lịch|travel|máy bay|khách sạn', 'Travel'], ['công việc|work|công|làm', 'Work'], ['sức khỏe|health|tap|gym|đi bộ|đạp xe', 'Health'], ['tiền|finance|chi tiêu|tiết kiệm', 'Finance'], ['nhạc|media|video|youtube|spotify', 'Media'], ['cài đặt|setting|wifi|bluetooth|pin|màn hình', 'Settings'], ['tự động|automation|shortcut|tự động hóa', 'Automation']]) {
    if (new RegExp(kw, 'i').test(p)) { category = cat; break; }
  }
  let status: 'active' | 'inactive' = 'active';
  let inputTemplate = '';
  return { name, category, description: prompt.trim().slice(0, 300) || 'A shortcut created from your request.', status, inputTemplate };
}

export async function generateShortcut(prompt: string, runtime: ProviderRuntime | null): Promise<{ shortcut: { name: string; category: string; description: string; status: 'active' | 'inactive'; inputTemplate: string }; generatedBy: string; usedAI: boolean }> {
  if (runtime) {
    let lastErr: any;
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
          usedAI: true,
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
  return { shortcut: offlineShortcut(prompt), generatedBy: 'offline-rules', usedAI: false };
}

/* ------------------------------------------------------------------ */
/* Action step generation                                             */
/* ------------------------------------------------------------------ */
const ACTION_SYSTEM = `You are an assistant for "iPhone Smart Hub" Shortcut Studio. Convert the user's request into a list of action steps for a visual Shortcut editor. Answer with ONE JSON object only (no markdown, no prose).

JSON shape:
{"name": string, "description": string, "actions": [
  {"type": "shortcut_input", "name": "Shortcut Input", "config": {}, "description": "Receives input when triggered"},
  {"type": "ask_ai", "name": "Ask AI", "config": {"prompt": "...", "provider": "default"}, "description": "..."}
]}

Available action types (use exactly these):
- shortcut_input: Receives input when Shortcut runs
- ask_for_input: Prompts user for text
- get_clipboard: Reads clipboard
- get_current_date: Returns current date/time
- get_current_location: Gets GPS location
- text: Static text block
- combine_text: Joins text variables
- split_text: Splits text by delimiter
- replace_text: Replaces substring
- speak_text: Speaks text aloud (TTS)
- open_app: Opens an app
- open_url: Opens URL in Safari
- open_maps: Opens Maps to a location
- open_safari: Opens URL in Safari
- open_spotify: Opens Spotify app
- play_music: Plays music
- pause_music: Pauses music
- next_track: Next track
- previous_track: Previous track
- select_playlist: Selects playlist
- get_battery_level: Battery percentage
- set_brightness: Screen brightness
- set_volume: Volume level
- set_focus_mode: Focus mode (Do Not Disturb, etc.)
- set_low_power_mode: Low Power Mode on/off
- if: Condition true/false
- otherwise: Else branch
- repeat: Repeat N times
- repeat_each: Iterate over list
- wait: Pause duration
- set_variable: Store named variable
- get_variable: Retrieve variable
- ask_ai: Send to AI provider
- summarize_text: Summarize text
- translate_text: Translate text
- extract_information: Extract structured info
- classify_text: Classify text
- generate_content: Generate new content
- http_request: HTTP request
- webhook: Trigger webhook
- send_to_n8n: Send to n8n
- receive_from_n8n: Receive from n8n
- send_message: Send text message
- create_message: Draft message
- find_messages: Search messages
- read_text: Read text from message

Rules:
1. Always start with shortcut_input as the first action
2. Each action must have: type, name, config (object with defaults), description
3. Config values should be meaningful defaults based on the user's request
4. Use {{variable_name}} to reference outputs from previous actions
5. Reply in the same language as the user
6. Output ONLY the JSON object`;

export async function generateShortcutActions(prompt: string, runtime: ProviderRuntime | null): Promise<{ name: string; description: string; actions: Array<{ type: string; name: string; config: Record<string, any>; description: string }>; generatedBy: string; usedAI: boolean }> {
  if (runtime) {
    let lastErr: any;
    let userMsg = prompt;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await complete(runtime, { system: ACTION_SYSTEM, messages: [{ role: 'user', content: userMsg }], json: true, maxTokens: 1500 });
        const data = extractJson(text);
        return {
          name: String(data.name || '').trim().slice(0, 80) || 'New Shortcut',
          description: String(data.description || '').slice(0, 300),
          actions: Array.isArray(data.actions) ? data.actions.map((a: any) => ({
            type: String(a.type || 'text'),
            name: String(a.name || 'Action'),
            config: a.config || {},
            description: String(a.description || ''),
          })) : [],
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

function offlineShortcutActions(prompt: string): { name: string; description: string; actions: Array<{ type: string; name: string; config: Record<string, any>; description: string }>; generatedBy: string; usedAI: boolean } {
  const p = prompt.toLowerCase();
  const name = prompt.trim().slice(0, 80) || 'New Shortcut';
  const actions: Array<{ type: string; name: string; config: Record<string, any>; description: string }> = [
    { type: 'shortcut_input', name: 'Shortcut Input', config: {}, description: 'Input received by this Shortcut' },
  ];
  if (/nói|speak|đọc|read/i.test(p)) {
    actions.push({ type: 'speak_text', name: 'Speak Text', config: { text: '{{shortcut_input}}' }, description: 'Speaks the input aloud' });
  } else if (/tóm tắt|summarize/i.test(p)) {
    actions.push({ type: 'ask_ai', name: 'Ask AI', config: { prompt: 'Tóm tắt: {{shortcut_input}}', provider: 'default' }, description: 'Summarizes the input using AI' });
    actions.push({ type: 'speak_text', name: 'Speak Text', config: { text: '{{aiResult}}' }, description: 'Speaks the AI summary' });
  } else if (/thời tiết|weather/i.test(p)) {
    actions.push({ type: 'http_request', name: 'HTTP Request', config: { method: 'GET', url: 'https://api.openweathermap.org/data/2.5/weather', body: '' }, description: 'Fetches weather data' });
    actions.push({ type: 'speak_text', name: 'Speak Text', config: { text: '{{response}}' }, description: 'Speaks the weather' });
  } else {
    actions.push({ type: 'ask_ai', name: 'Ask AI', config: { prompt: prompt, provider: 'default' }, description: 'Processes the request with AI' });
  }
  return { name, description: prompt.trim().slice(0, 300) || 'A shortcut created from your request.', actions, generatedBy: 'offline-rules', usedAI: false };
}



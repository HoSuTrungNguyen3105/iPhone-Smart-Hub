import type { SupportLevel } from './types';
import { SUPPORT } from './catalog';

/* ========================================================================
   Studio Action Library – internal action definitions for the Shortcut Studio
   ======================================================================== */

export type ActionCategory =
  | 'input' | 'text' | 'application' | 'music' | 'system'
  | 'logic' | 'ai' | 'network' | 'messaging';

export interface ActionDef {
  id: string;            // e.g. 'shortcut_input', 'ask_ai', 'speak_text'
  name: string;          // e.g. 'Shortcut Input', 'Ask AI'
  category: ActionCategory;
  icon: string;          // lucide icon name
  color: string;         // css rgb triplet
  description: string;
  inputs: Record<string, { label: string; placeholder?: string; type?: 'text' | 'number' | 'select' | 'checkbox' | 'variable'; options?: string[] }>;
  outputs: Record<string, string>; // outputVarId -> description
  defaults: Record<string, any>;
  compatibility: SupportLevel;
  reason?: string;
  alternative?: string;
}

/** Action library – all actions available in the Shortcut Studio. */
export const ACTION_LIBRARY: ActionDef[] = [
  /* --------------------------------- Input --------------------------------- */
  {
    id: 'shortcut_input', name: 'Shortcut Input', category: 'input',
    icon: 'Smartphone', color: '56 189 248',
    description: 'Receives input when the Shortcut is triggered.',
    inputs: {},
    outputs: { shortcutInput: 'The input passed into the Shortcut' },
    defaults: {}, compatibility: 'web',
  },
  {
    id: 'ask_for_input', name: 'Ask for Input', category: 'input',
    icon: 'TextCursor', color: '56 189 248',
    description: 'Prompts the user to enter text when the Shortcut runs.',
    inputs: { prompt: { label: 'Prompt', type: 'text', placeholder: 'What would you like to enter?' } },
    outputs: { userText: 'Text entered by the user' },
    defaults: { prompt: '' }, compatibility: 'permission',
    reason: 'iOS shows a system prompt asking the user for input.',
    alternative: 'Use Shortcut Input if data comes from a share sheet or another app.',
  },
  {
    id: 'get_clipboard', name: 'Get Clipboard', category: 'input',
    icon: 'Clipboard', color: '56 189 248',
    description: 'Reads the current contents of the clipboard.',
    inputs: {},
    outputs: { clipboardText: 'Clipboard content' },
    defaults: {}, compatibility: 'permission',
    reason: 'Reading the clipboard requires user permission on iOS.',
    alternative: 'Ask the user to paste text via Ask for Input.',
  },
  {
    id: 'get_current_date', name: 'Get Current Date', category: 'input',
    icon: 'Clock', color: '56 189 248',
    description: 'Returns the current date and time.',
    inputs: { format: { label: 'Format', type: 'text', placeholder: 'e.g. yyyy-MM-dd HH:mm' } },
    outputs: { currentDate: 'Formatted date string' },
    defaults: { format: 'yyyy-MM-dd HH:mm' }, compatibility: 'web',
  },
  {
    id: 'get_current_location', name: 'Get Current Location', category: 'input',
    icon: 'MapPin', color: '56 189 248',
    description: 'Retrieves the device’s current GPS location.',
    inputs: {},
    outputs: { latitude: 'Latitude', longitude: 'Longitude', address: 'Address' },
    defaults: {}, compatibility: 'permission',
    reason: 'Location access requires iOS permission.',
    alternative: 'Skip location if not essential to your Shortcut.',
  },

  /* --------------------------------- Text ---------------------------------- */
  {
    id: 'text', name: 'Text', category: 'text',
    icon: 'Type', color: '251 146 60',
    description: 'Static text block.',
    inputs: { content: { label: 'Content', type: 'text', placeholder: 'Enter static text…' } },
    outputs: { text: 'The text content' },
    defaults: { content: '' }, compatibility: 'web',
  },
  {
    id: 'combine_text', name: 'Combine Text', category: 'text',
    icon: 'Merge', color: '251 146 60',
    description: 'Joins multiple text variables into one string.',
    inputs: { parts: { label: 'Parts', type: 'text', placeholder: '{{var1}} {{var2}}' }, separator: { label: 'Separator', type: 'text', placeholder: ' ' } },
    outputs: { combined: 'Combined text' },
    defaults: { parts: '{{var1}} {{var2}}', separator: ' ' }, compatibility: 'web',
  },
  {
    id: 'split_text', name: 'Split Text', category: 'text',
    icon: 'Scissors', color: '251 146 60',
    description: 'Splits text into a list using a delimiter.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{input}}' }, delimiter: { label: 'Delimiter', type: 'text', placeholder: ',' } },
    outputs: { items: 'List of text items' },
    defaults: { text: '{{input}}', delimiter: ',' }, compatibility: 'web',
  },
  {
    id: 'replace_text', name: 'Replace Text', category: 'text',
    icon: 'Edit', color: '251 146 60',
    description: 'Replaces occurrences of a substring.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{input}}' }, find: { label: 'Find', type: 'text', placeholder: 'old' }, replace: { label: 'Replace with', type: 'text', placeholder: 'new' } },
    outputs: { result: 'Replaced text' },
    defaults: { text: '{{input}}', find: '', replace: '' }, compatibility: 'web',
  },
  {
    id: 'speak_text', name: 'Speak Text', category: 'text',
    icon: 'Mic', color: '251 146 60',
    description: 'Speaks the provided text aloud using iOS TTS.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{aiResult}}' } },
    outputs: {}, defaults: { text: '' }, compatibility: 'permission',
    reason: 'iOS speaks text through the system voice.',
    alternative: 'Use a notification if you do not need audio output.',
  },

  /* ----------------------------- Application ----------------------------- */
  {
    id: 'open_app', name: 'Open App', category: 'application',
    icon: 'Layout', color: '96 165 250',
    description: 'Opens an app on the iPhone.',
    inputs: { appName: { label: 'App name', type: 'text', placeholder: 'Spotify' } },
    outputs: {}, defaults: { appName: '' }, compatibility: 'shortcuts',
    reason: 'iOS can open apps through a Shortcut action.',
    alternative: 'Use Open URL for web-based services.',
  },
  {
    id: 'open_url', name: 'Open URL', category: 'application',
    icon: 'LinkExternal', color: '96 165 250',
    description: 'Opens a URL in Safari or the default browser.',
    inputs: { url: { label: 'URL', type: 'text', placeholder: 'https://…' } },
    outputs: {}, defaults: { url: '' }, compatibility: 'web',
  },
  {
    id: 'open_maps', name: 'Open Maps', category: 'application',
    icon: 'MapPin', color: '96 165 250',
    description: 'Opens Apple Maps to a location.',
    inputs: { address: { label: 'Address', type: 'text', placeholder: '1 Infinite Loop, Cupertino' } },
    outputs: {}, defaults: { address: '' }, compatibility: 'shortcuts',
    reason: 'Opens the Maps app via a Shortcut action.',
    alternative: 'Use Open URL with a maps link.',
  },
  {
    id: 'open_safari', name: 'Open Safari', category: 'application',
    icon: 'Compass', color: '96 165 250',
    description: 'Opens a URL specifically in Safari.',
    inputs: { url: { label: 'URL', type: 'text', placeholder: 'https://…' } },
    outputs: {}, defaults: { url: '' }, compatibility: 'web',
  },
  {
    id: 'open_spotify', name: 'Open Spotify', category: 'application',
    icon: 'Music', color: '96 165 250',
    description: 'Opens the Spotify app.',
    inputs: {}, outputs: {}, defaults: {}, compatibility: 'shortcuts',
    reason: 'Launches the Spotify app through a Shortcut.',
    alternative: 'Use Open App with “Spotify”.',
  },

  /* --------------------------------- Music --------------------------------- */
  {
    id: 'play_music', name: 'Play Music', category: 'music',
    icon: 'Play', color: '167 139 250',
    description: 'Plays music on the device.',
    inputs: { playlist: { label: 'Playlist', type: 'text', placeholder: 'Optional playlist name' } },
    outputs: {}, defaults: { playlist: '' }, compatibility: 'shortcuts',
    reason: 'Music playback is handled by a Shortcut on iOS.',
    alternative: 'Use Open App to launch Music.',
  },
  {
    id: 'pause_music', name: 'Pause Music', category: 'music',
    icon: 'Pause', color: '167 139 250',
    description: 'Pauses current music playback.',
    inputs: {}, outputs: {}, defaults: {}, compatibility: 'shortcuts',
  },
  {
    id: 'next_track', name: 'Next Track', category: 'music',
    icon: 'SkipForward', color: '167 139 250',
    description: 'Skips to the next track.',
    inputs: {}, outputs: {}, defaults: {}, compatibility: 'shortcuts',
  },
  {
    id: 'previous_track', name: 'Previous Track', category: 'music',
    icon: 'SkipBack', color: '167 139 250',
    description: 'Goes to the previous track.',
    inputs: {}, outputs: {}, defaults: {}, compatibility: 'shortcuts',
  },
  {
    id: 'select_playlist', name: 'Select Playlist', category: 'music',
    icon: 'ListMusic', color: '167 139 250',
    description: 'Chooses a playlist to play.',
    inputs: { playlistName: { label: 'Playlist name', type: 'text', placeholder: 'Workout' } },
    outputs: {}, defaults: { playlistName: '' }, compatibility: 'shortcuts',
  },

  /* --------------------------------- System -------------------------------- */
  {
    id: 'get_battery_level', name: 'Get Battery Level', category: 'system',
    icon: 'Battery', color: '244 114 182',
    description: 'Returns the current battery percentage.',
    inputs: {}, outputs: { batteryPercent: 'Battery percentage (0–100)' },
    defaults: {}, compatibility: 'permission',
    reason: 'Battery status requires iOS permission.',
    alternative: 'Skip if battery awareness is not needed.',
  },
  {
    id: 'set_brightness', name: 'Set Brightness', category: 'system',
    icon: 'Sun', color: '244 114 182',
    description: 'Adjusts screen brightness.',
    inputs: { level: { label: 'Brightness %', type: 'number', placeholder: '50' } },
    outputs: {}, defaults: { level: 50 }, compatibility: 'shortcuts',
    reason: 'Brightness control is done via a Shortcut action.',
    alternative: 'Adjust manually in Control Center.',
  },
  {
    id: 'set_volume', name: 'Set Volume', category: 'system',
    icon: 'Volume2', color: '244 114 182',
    description: 'Sets the system volume level.',
    inputs: { level: { label: 'Volume %', type: 'number', placeholder: '50' } },
    outputs: {}, defaults: { level: 50 }, compatibility: 'shortcuts',
    reason: 'Volume control requires a Shortcut action.',
    alternative: 'Use physical volume buttons.',
  },
  {
    id: 'set_focus_mode', name: 'Set Focus Mode', category: 'system',
    icon: 'Moon', color: '244 114 182',
    description: 'Activates a Focus mode (Do Not Disturb, Work, Sleep…).',
    inputs: { focusName: { label: 'Focus name', type: 'text', placeholder: 'Do Not Disturb' } },
    outputs: {}, defaults: { focusName: 'Do Not Disturb' }, compatibility: 'shortcuts',
  },
  {
    id: 'set_low_power_mode', name: 'Set Low Power Mode', category: 'system',
    icon: 'BatteryLow', color: '244 114 182',
    description: 'Enables or disables Low Power Mode.',
    inputs: { enabled: { label: 'Enable', type: 'checkbox' } },
    outputs: {}, defaults: { enabled: true }, compatibility: 'shortcuts',
  },

  /* --------------------------------- Logic --------------------------------- */
  {
    id: 'if', name: 'If', category: 'logic',
    icon: 'GitBranch', color: '74 222 128',
    description: 'Conditional branch: true / false paths.',
    inputs: { condition: { label: 'Condition', type: 'text', placeholder: '{{batteryPercent}} < 20' } },
    outputs: {}, defaults: { condition: '' }, compatibility: 'web',
  },
  {
    id: 'otherwise', name: 'Otherwise', category: 'logic',
    icon: 'GitBranch', color: '74 222 128',
    description: 'Else branch for an If action.',
    inputs: {}, outputs: {}, defaults: {}, compatibility: 'web',
  },
  {
    id: 'repeat', name: 'Repeat', category: 'logic',
    icon: 'RefreshCw', color: '74 222 128',
    description: 'Repeats a block of actions N times.',
    inputs: { times: { label: 'Times', type: 'number', placeholder: '3' } },
    outputs: {}, defaults: { times: 1 }, compatibility: 'web',
  },
  {
    id: 'repeat_each', name: 'Repeat with Each', category: 'logic',
    icon: 'Layers', color: '74 222 128',
    description: 'Iterates over a list of items.',
    inputs: { items: { label: 'Items', type: 'text', placeholder: '{{list}}' } },
    outputs: { item: 'Current item in iteration' },
    defaults: { items: '' }, compatibility: 'web',
  },
  {
    id: 'wait', name: 'Wait', category: 'logic',
    icon: 'Timer', color: '74 222 128',
    description: 'Pauses the Shortcut for a duration.',
    inputs: { seconds: { label: 'Seconds', type: 'number', placeholder: '5' } },
    outputs: {}, defaults: { seconds: 5 }, compatibility: 'web',
  },
  {
    id: 'set_variable', name: 'Set Variable', category: 'logic',
    icon: 'Save', color: '74 222 128',
    description: 'Stores a value in a named variable.',
    inputs: { name: { label: 'Variable name', type: 'text', placeholder: 'myVar' }, value: { label: 'Value', type: 'text', placeholder: '{{input}}' } },
    outputs: {}, defaults: { name: '', value: '' }, compatibility: 'web',
  },
  {
    id: 'get_variable', name: 'Get Variable', category: 'logic',
    icon: 'Database', color: '74 222 128',
    description: 'Retrieves a previously stored variable.',
    inputs: { name: { label: 'Variable name', type: 'text', placeholder: 'myVar' } },
    outputs: { value: 'Stored value' },
    defaults: { name: '' }, compatibility: 'web',
  },

  /* --------------------------------- AI ------------------------------------ */
  {
    id: 'ask_ai', name: 'Ask AI', category: 'ai',
    icon: 'Sparkles', color: '167 139 250',
    description: 'Sends text to an AI provider and returns the response.',
    inputs: { prompt: { label: 'Prompt', type: 'text', placeholder: 'Summarize: {{sharedText}}' }, provider: { label: 'Provider', type: 'select', options: ['default', 'openai', 'gemini', 'groq', 'anthropic', 'ollama'] } },
    outputs: { result: 'AI response text' },
    defaults: { prompt: '{{input}}', provider: 'default' }, compatibility: 'api',
    reason: 'AI calls require an API key and external provider.',
    alternative: 'Use Summarize Text for simpler summarisation.',
  },
  {
    id: 'summarize_text', name: 'Summarize Text', category: 'ai',
    icon: 'LayoutList', color: '167 139 250',
    description: 'Summarises provided text into key points.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{articleText}}' } },
    outputs: { summary: 'Summarised text' },
    defaults: { text: '' }, compatibility: 'api',
    reason: 'Summarisation uses an AI provider.',
    alternative: 'Ask AI with a custom summarise prompt.',
  },
  {
    id: 'translate_text', name: 'Translate Text', category: 'ai',
    icon: 'Languages', color: '167 139 250',
    description: 'Translates text to another language.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{input}}' }, targetLang: { label: 'Target language', type: 'text', placeholder: 'English' } },
    outputs: { translated: 'Translated text' },
    defaults: { text: '', targetLang: 'English' }, compatibility: 'api',
  },
  {
    id: 'extract_information', name: 'Extract Information', category: 'ai',
    icon: 'Search', color: '167 139 250',
    description: 'Extracts structured information from unstructured text.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{emailBody}}' }, fields: { label: 'Fields to extract', type: 'text', placeholder: 'date, time, location' } },
    outputs: { extracted: 'Extracted information (JSON)' },
    defaults: { text: '', fields: '' }, compatibility: 'api',
  },
  {
    id: 'classify_text', name: 'Classify Text', category: 'ai',
    icon: 'SortAsc', color: '167 139 250',
    description: 'Classifies text into categories.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{input}}' }, categories: { label: 'Categories', type: 'text', placeholder: 'work, personal, spam' } },
    outputs: { category: 'Assigned category' },
    defaults: { text: '', categories: '' }, compatibility: 'api',
  },
  {
    id: 'generate_content', name: 'Generate Content', category: 'ai',
    icon: 'PenTool', color: '167 139 250',
    description: 'Generates new content from a prompt.',
    inputs: { prompt: { label: 'Prompt', type: 'text', placeholder: 'Write a message about…' } },
    outputs: { content: 'Generated content' },
    defaults: { prompt: '' }, compatibility: 'api',
  },

  /* --------------------------------- Network ------------------------------- */
  {
    id: 'http_request', name: 'HTTP Request', category: 'network',
    icon: 'Globe', color: '251 146 60',
    description: 'Sends an HTTP request to a URL.',
    inputs: { method: { label: 'Method', type: 'select', options: ['GET', 'POST', 'PUT', 'DELETE'] }, url: { label: 'URL', type: 'text', placeholder: 'https://api.example.com' }, body: { label: 'Body', type: 'text', placeholder: '{{json}}' } },
    outputs: { response: 'Response body', statusCode: 'HTTP status code' },
    defaults: { method: 'GET', url: '', body: '' }, compatibility: 'api',
    reason: 'HTTP requests are simulated unless Live HTTP is enabled.',
    alternative: 'Use Webhook for server-side automation.',
  },
  {
    id: 'webhook', name: 'Webhook', category: 'network',
    icon: 'LinkExternal', color: '251 146 60',
    description: 'Triggers an external webhook URL.',
    inputs: { url: { label: 'Webhook URL', type: 'text', placeholder: 'https://hooks.example.com/…' }, payload: { label: 'Payload', type: 'text', placeholder: '{{json}}' } },
    outputs: {}, defaults: { url: '', payload: '' }, compatibility: 'api',
  },
  {
    id: 'send_to_n8n', name: 'Send to n8n', category: 'network',
    icon: 'LinkExternal', color: '251 146 60',
    description: 'Sends data to an n8n workflow webhook.',
    inputs: { webhookUrl: { label: 'n8n Webhook URL', type: 'text', placeholder: 'https://n8n.example.com/webhook/…' }, data: { label: 'Data', type: 'text', placeholder: '{{json}}' } },
    outputs: {}, defaults: { webhookUrl: '', data: '' }, compatibility: 'api',
  },
  {
    id: 'receive_from_n8n', name: 'Receive from n8n', category: 'network',
    icon: 'Inbox', color: '251 146 60',
    description: 'Receives data from an n8n workflow.',
    inputs: { webhookUrl: { label: 'n8n Webhook URL', type: 'text', placeholder: 'https://n8n.example.com/webhook/…' } },
    outputs: { result: 'Data from n8n' },
    defaults: { webhookUrl: '' }, compatibility: 'api',
  },

  /* --------------------------------- Messaging ----------------------------- */
  {
    id: 'send_message', name: 'Send Message', category: 'messaging',
    icon: 'MessageCircle', color: '244 114 182',
    description: 'Sends a text message.',
    inputs: { recipient: { label: 'Recipient', type: 'text', placeholder: '+1 555 000 0000' }, text: { label: 'Message', type: 'text', placeholder: '{{aiResult}}' } },
    outputs: {}, defaults: { recipient: '', text: '' }, compatibility: 'permission',
    reason: 'Sending messages requires iOS permission.',
    alternative: 'Use Open URL with a messages link.',
  },
  {
    id: 'create_message', name: 'Create Message', category: 'messaging',
    icon: 'Edit3', color: '244 114 182',
    description: 'Drafts a message without sending.',
    inputs: { recipient: { label: 'Recipient', type: 'text', placeholder: 'Contact name' }, text: { label: 'Message', type: 'text', placeholder: '{{input}}' } },
    outputs: {}, defaults: { recipient: '', text: '' }, compatibility: 'permission',
  },
  {
    id: 'find_messages', name: 'Find Messages', category: 'messaging',
    icon: 'Search', color: '244 114 182',
    description: 'Searches existing messages.',
    inputs: { query: { label: 'Search query', type: 'text', placeholder: 'invoice' } },
    outputs: { results: 'Matching messages' },
    defaults: { query: '' }, compatibility: 'permission',
    reason: 'Reading message history requires iOS permission.',
    alternative: 'Use Shortcut Input if messages are shared into the Shortcut.',
  },
  {
    id: 'read_text', name: 'Read Text', category: 'messaging',
    icon: 'FileText', color: '244 114 182',
    description: 'Reads text from a message source.',
    inputs: { source: { label: 'Source', type: 'text', placeholder: '{{message}}' } },
    outputs: { content: 'Extracted text' },
    defaults: { source: '' }, compatibility: 'permission',
  },
];

/** Map of action id -> ActionDef for quick lookup. */
export const ACTION_MAP: Record<string, ActionDef> = Object.fromEntries(
  ACTION_LIBRARY.map((a) => [a.id, a])
);

/** Default workflow name. */
export const DEFAULT_WORKFLOW_NAME = 'My Shortcut';

/** Convert an ActionDef into a new StudioAction instance. */
export function createActionFromDef(def: ActionDef, x = 0, y = 0): StudioAction {
  return {
    id: `action_${Date.now().toString(36)}`,
    type: def.id,
    name: def.name,
    icon: def.icon,
    color: def.color,
    config: { ...def.defaults },
    inputs: {},
    outputs: {},
    position: { x, y },
    compatibility: def.compatibility,
    reason: def.reason,
    alternative: def.alternative,
  };
}

/* ========================================================================
   Studio state types
   ======================================================================== */

export interface Variable {
  id: string;
  name: string;
  sourceActionId: string;
  outputVarId: string;
}

export interface StudioAction {
  id: string;
  type: string;
  name: string;
  icon: string;
  color: string;
  config: Record<string, any>;
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  position: { x: number; y: number };
  compatibility?: SupportLevel;
  reason?: string;
  alternative?: string;
}

export interface StudioWorkflow {
  id: string;
  name: string;
  description: string;
  actions: StudioAction[];
  variables: Variable[];
  createdAt: string;
  updatedAt: string;
}

export interface StudioHistoryEntry {
  workflow: StudioWorkflow;
  timestamp: string;
}

export interface StudioState {
  workflow: StudioWorkflow;
  history: StudioHistoryEntry[];
  historyIndex: number;
  selectedActionId: string | null;
  clipboard: StudioAction | null;
  isDirty: boolean;
}

export function blankStudioWorkflow(name = DEFAULT_WORKFLOW_NAME): StudioWorkflow {
  const now = new Date().toISOString();
  return {
    id: `studio_${Date.now().toString(36)}`,
    name,
    description: '',
    actions: [],
    variables: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function blankStudioState(name = DEFAULT_WORKFLOW_NAME): StudioState {
  const wf = blankStudioWorkflow(name);
  return {
    workflow: wf,
    history: [{ workflow: { ...wf }, timestamp: nowIso() }],
    historyIndex: 0,
    selectedActionId: null,
    clipboard: null,
    isDirty: false,
  };
}

function nowIso() { return new Date().toISOString(); }

export function pushHistory(state: StudioState): StudioState {
  const next = {
    ...state,
    history: [
      ...state.history.slice(0, state.historyIndex + 1),
      { workflow: { ...state.workflow }, timestamp: nowIso() },
    ],
    historyIndex: state.historyIndex + 1,
    selectedActionId: null,
    isDirty: true,
  };
  // Cap history length
  if (next.history.length > 50) {
    next.history = next.history.slice(-50);
    next.historyIndex = next.history.length - 1;
  }
  return next;
}

export function canUndo(state: StudioState): boolean {
  return state.historyIndex > 0;
}

export function canRedo(state: StudioState): boolean {
  return state.historyIndex < state.history.length - 1;
}

export function undo(state: StudioState): StudioState | null {
  if (!canUndo(state)) return null;
  const idx = state.historyIndex - 1;
  return {
    ...state,
    historyIndex: idx,
    workflow: { ...state.history[idx].workflow },
    selectedActionId: null,
    isDirty: true,
  };
}

export function redo(state: StudioState): StudioState | null {
  if (!canRedo(state)) return null;
  const idx = state.historyIndex + 1;
  return {
    ...state,
    historyIndex: idx,
    workflow: { ...state.history[idx].workflow },
    selectedActionId: null,
    isDirty: true,
  };
}

export function addAction(state: StudioState, action: StudioAction): StudioState {
  const next = pushHistory(state);
  next.workflow.actions = [...next.workflow.actions, action];
  next.selectedActionId = action.id;
  return next;
}

export function removeAction(state: StudioState, actionId: string): StudioState {
  const next = pushHistory(state);
  next.workflow.actions = next.workflow.actions.filter((a) => a.id !== actionId);
  if (next.selectedActionId === actionId) next.selectedActionId = null;
  return next;
}

export function duplicateAction(state: StudioState, actionId: string): StudioState {
  const next = pushHistory(state);
  const idx = next.workflow.actions.findIndex((a) => a.id === actionId);
  if (idx < 0) return next;
  const original = next.workflow.actions[idx];
  const copy: StudioAction = {
    ...original,
    id: `action_${Date.now().toString(36)}`,
    name: `${original.name} (Copy)`,
  };
  next.workflow.actions.splice(idx + 1, 0, copy);
  next.selectedActionId = copy.id;
  return next;
}

export function moveAction(state: StudioState, actionId: string, newIndex: number): StudioState {
  const next = pushHistory(state);
  const actions = [...next.workflow.actions];
  const idx = actions.findIndex((a) => a.id === actionId);
  if (idx < 0) return next;
  const [removed] = actions.splice(idx, 1);
  actions.splice(Math.max(0, Math.min(newIndex, actions.length)), 0, removed);
  next.workflow.actions = actions;
  next.selectedActionId = actionId;
  return next;
}

export function patchAction(state: StudioState, actionId: string, patch: Partial<StudioAction>): StudioState {
  const next = pushHistory(state);
  next.workflow.actions = next.workflow.actions.map((a) => {
    if (a.id !== actionId) return a;
    return { ...a, ...patch };
  });
  next.selectedActionId = actionId;
  return next;
}

export function setWorkflowName(state: StudioState, name: string): StudioState {
  const next = pushHistory(state);
  next.workflow.name = name;
  next.workflow.updatedAt = nowIso();
  return next;
}

export function setWorkflowDescription(state: StudioState, desc: string): StudioState {
  const next = pushHistory(state);
  next.workflow.description = desc;
  next.workflow.updatedAt = nowIso();
  return next;
}

export function addVariable(state: StudioState, actionId: string, outputVarId: string, varName: string): StudioState {
  const next = pushHistory(state);
  const existing = next.workflow.variables.find((v) => v.sourceActionId === actionId && v.outputVarId === outputVarId);
  if (existing) return next;
  next.workflow.variables.push({
    id: `var_${Date.now().toString(36)}`,
    name: varName,
    sourceActionId: actionId,
    outputVarId,
  });
  return next;
}

export function removeVariable(state: StudioState, variableId: string): StudioState {
  const next = pushHistory(state);
  next.workflow.variables = next.workflow.variables.filter((v) => v.id !== variableId);
  return next;
}

export function getOutputVariablesForAction(state: StudioState, actionId: string): Variable[] {
  return state.workflow.variables.filter((v) => v.sourceActionId === actionId);
}

export function getVariableSuggestions(state: StudioState, excludeActionId?: string): { label: string; value: string }[] {
  const suggestions: { label: string; value: string }[] = [];
  for (const v of state.workflow.variables) {
    if (excludeActionId && v.sourceActionId === excludeActionId) continue;
    const action = state.workflow.actions.find((a) => a.id === v.sourceActionId);
    suggestions.push({
      label: `{{${v.name}}} (from ${action?.name || 'Unknown'})`,
      value: `{{${v.name}}}`,
    });
  }
  suggestions.push({ label: '{{shortcut_input}}', value: '{{shortcut_input}}' });
  return suggestions;
}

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
  inputs: Record<string, { label: string; placeholder?: string; type?: 'text' | 'number' | 'select' | 'checkbox' | 'variable'; options?: string[]; required?: boolean }>;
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
    inputs: { content: { label: 'Content', type: 'text', placeholder: 'Enter static text…', required: true } },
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
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{aiResult}}', required: true } },
    outputs: {}, defaults: { text: '' }, compatibility: 'permission',
    reason: 'iOS speaks text through the system voice.',
    alternative: 'Use a notification if you do not need audio output.',
  },

  /* ----------------------------- Application ----------------------------- */
  {
    id: 'open_app', name: 'Open App', category: 'application',
    icon: 'Layout', color: '96 165 250',
    description: 'Opens an app on the iPhone.',
    inputs: { appName: { label: 'App name', type: 'text', placeholder: 'Spotify', required: true } },
    outputs: {}, defaults: { appName: '' }, compatibility: 'shortcuts',
    reason: 'iOS can open apps through a Shortcut action.',
    alternative: 'Use Open URL for web-based services.',
  },
  {
    id: 'open_url', name: 'Open URL', category: 'application',
    icon: 'LinkExternal', color: '96 165 250',
    description: 'Opens a URL in Safari or the default browser.',
    inputs: { url: { label: 'URL', type: 'text', placeholder: 'https://…', required: true } },
    outputs: {}, defaults: { url: '' }, compatibility: 'web',
  },
  {
    id: 'open_maps', name: 'Open Maps', category: 'application',
    icon: 'MapPin', color: '96 165 250',
    description: 'Opens Apple Maps to a location.',
    inputs: { address: { label: 'Address', type: 'text', placeholder: '1 Infinite Loop, Cupertino', required: true } },
    outputs: {}, defaults: { address: '' }, compatibility: 'shortcuts',
    reason: 'Opens the Maps app via a Shortcut action.',
    alternative: 'Use Open URL with a maps link.',
  },
  {
    id: 'open_safari', name: 'Open Safari', category: 'application',
    icon: 'Compass', color: '96 165 250',
    description: 'Opens a URL specifically in Safari.',
    inputs: { url: { label: 'URL', type: 'text', placeholder: 'https://…', required: true } },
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
  {
    id: 'set_wifi', name: 'Set Wi-Fi', category: 'system',
    icon: 'Wifi', color: '244 114 182',
    description: 'Turns Wi-Fi on or off.',
    inputs: { Mode: { label: 'Wi-Fi State', type: 'select', options: ['On', 'Off'], required: true } },
    outputs: {}, defaults: { Mode: 'On' }, compatibility: 'shortcuts',
    reason: 'This action requires permission to control Wi-Fi on your device.',
    alternative: 'If your iPhone does not offer Set Wi-Fi inside a Shortcut, add it in the Personal Automation itself.',
  },
  {
    id: 'set_airplane_mode', name: 'Set Airplane Mode', category: 'system',
    icon: 'Plane', color: '244 114 182',
    description: 'Turns Airplane Mode on or off.',
    inputs: { Mode: { label: 'Airplane Mode', type: 'select', options: ['On', 'Off'], required: true } },
    outputs: {}, defaults: { Mode: 'Off' }, compatibility: 'shortcuts',
    reason: 'This action requires permission to change Airplane Mode on your device.',
  },

  /* --------------------------------- Logic --------------------------------- */
  {
    id: 'if', name: 'If', category: 'logic',
    icon: 'GitBranch', color: '74 222 128',
    description: 'Conditional branch: true / false paths.',
    inputs: { condition: { label: 'Condition', type: 'text', placeholder: '{{batteryPercent}} < 20', required: true } },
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
    inputs: { items: { label: 'Items', type: 'text', placeholder: '{{list}}', required: true } },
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
    inputs: { name: { label: 'Variable name', type: 'text', placeholder: 'myVar', required: true }, value: { label: 'Value', type: 'text', placeholder: '{{input}}', required: true } },
    outputs: {}, defaults: { name: '', value: '' }, compatibility: 'web',
  },
  {
    id: 'get_variable', name: 'Get Variable', category: 'logic',
    icon: 'Database', color: '74 222 128',
    description: 'Retrieves a previously stored variable.',
    inputs: { name: { label: 'Variable name', type: 'text', placeholder: 'myVar', required: true } },
    outputs: { value: 'Stored value' },
    defaults: { name: '' }, compatibility: 'web',
  },

  /* --------------------------------- AI ------------------------------------ */
  {
    id: 'ask_ai', name: 'Ask AI', category: 'ai',
    icon: 'Sparkles', color: '167 139 250',
    description: 'Sends text to an AI provider and returns the response.',
    inputs: { prompt: { label: 'Prompt', type: 'text', placeholder: 'Summarize: {{sharedText}}', required: true }, provider: { label: 'Provider', type: 'select', options: ['default', 'openai', 'gemini', 'groq', 'anthropic', 'ollama'] } },
    outputs: { result: 'AI response text' },
    defaults: { prompt: '{{input}}', provider: 'default' }, compatibility: 'api',
    reason: 'AI calls require an API key and external provider.',
    alternative: 'Use Summarize Text for simpler summarisation.',
  },
  {
    id: 'summarize_text', name: 'Summarize Text', category: 'ai',
    icon: 'LayoutList', color: '167 139 250',
    description: 'Summarises provided text into key points.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{articleText}}', required: true } },
    outputs: { summary: 'Summarised text' },
    defaults: { text: '' }, compatibility: 'api',
    reason: 'Summarisation uses an AI provider.',
    alternative: 'Ask AI with a custom summarise prompt.',
  },
  {
    id: 'translate_text', name: 'Translate Text', category: 'ai',
    icon: 'Languages', color: '167 139 250',
    description: 'Translates text to another language.',
    inputs: { text: { label: 'Text', type: 'text', placeholder: '{{input}}', required: true }, targetLang: { label: 'Target language', type: 'text', placeholder: 'English' } },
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
    inputs: { method: { label: 'Method', type: 'select', options: ['GET', 'POST', 'PUT', 'DELETE'] }, url: { label: 'URL', type: 'text', placeholder: 'https://api.example.com', required: true }, body: { label: 'Body', type: 'text', placeholder: '{{json}}' } },
    outputs: { response: 'Response body', statusCode: 'HTTP status code' },
    defaults: { method: 'GET', url: '', body: '' }, compatibility: 'api',
    reason: 'HTTP requests are simulated unless Live HTTP is enabled.',
    alternative: 'Use Webhook for server-side automation.',
  },
  {
    id: 'webhook', name: 'Webhook', category: 'network',
    icon: 'LinkExternal', color: '251 146 60',
    description: 'Triggers an external webhook URL.',
    inputs: { url: { label: 'Webhook URL', type: 'text', placeholder: 'https://hooks.example.com/…', required: true }, payload: { label: 'Payload', type: 'text', placeholder: '{{json}}' } },
    outputs: {}, defaults: { url: '', payload: '' }, compatibility: 'api',
  },
  {
    id: 'send_to_n8n', name: 'Send to n8n', category: 'network',
    icon: 'LinkExternal', color: '251 146 60',
    description: 'Sends data to an n8n workflow webhook.',
    inputs: { webhookUrl: { label: 'n8n Webhook URL', type: 'text', placeholder: 'https://n8n.example.com/webhook/…', required: true }, data: { label: 'Data', type: 'text', placeholder: '{{json}}' } },
    outputs: {}, defaults: { webhookUrl: '', data: '' }, compatibility: 'api',
  },
  {
    id: 'receive_from_n8n', name: 'Receive from n8n', category: 'network',
    icon: 'Inbox', color: '251 146 60',
    description: 'Receives data from an n8n workflow.',
    inputs: { webhookUrl: { label: 'n8n Webhook URL', type: 'text', placeholder: 'https://n8n.example.com/webhook/…', required: true } },
    outputs: { result: 'Data from n8n' },
    defaults: { webhookUrl: '' }, compatibility: 'api',
  },

  /* --------------------------------- Messaging ----------------------------- */
  {
    id: 'send_message', name: 'Send Message', category: 'messaging',
    icon: 'MessageCircle', color: '244 114 182',
    description: 'Sends a text message.',
    inputs: { recipient: { label: 'Recipient', type: 'text', placeholder: '+1 555 000 0000', required: true }, text: { label: 'Message', type: 'text', placeholder: '{{aiResult}}', required: true } },
    outputs: {}, defaults: { recipient: '', text: '' }, compatibility: 'permission',
    reason: 'Sending messages requires iOS permission.',
    alternative: 'Use Open URL with a messages link.',
  },
  {
    id: 'create_message', name: 'Create Message', category: 'messaging',
    icon: 'Edit3', color: '244 114 182',
    description: 'Drafts a message without sending.',
    inputs: { recipient: { label: 'Recipient', type: 'text', placeholder: 'Contact name', required: true }, text: { label: 'Message', type: 'text', placeholder: '{{input}}' } },
    outputs: {}, defaults: { recipient: '', text: '' }, compatibility: 'permission',
  },
  {
    id: 'find_messages', name: 'Find Messages', category: 'messaging',
    icon: 'Search', color: '244 114 182',
    description: 'Searches existing messages.',
    inputs: { query: { label: 'Search query', type: 'text', placeholder: 'invoice', required: true } },
    outputs: { results: 'Matching messages' },
    defaults: { query: '' }, compatibility: 'permission',
    reason: 'Reading message history requires iOS permission.',
    alternative: 'Use Shortcut Input if messages are shared into the Shortcut.',
  },
  {
    id: 'show_notification', name: 'Show Notification', category: 'messaging',
    icon: 'Bell', color: '244 114 182',
    description: 'Shows a notification banner on the iPhone.',
    inputs: {
      NotificationActionTitle: { label: 'Title', type: 'text', placeholder: 'Wi-Fi' },
      NotificationActionBody: { label: 'Body', type: 'text', placeholder: 'Welcome home!', required: true },
    },
    outputs: {}, defaults: { NotificationActionTitle: '', NotificationActionBody: '' }, compatibility: 'permission',
    reason: 'The Shortcuts app needs notification permission to show banners.',
    alternative: 'Use Speak Text if a banner is not required.',
  },
  {
    id: 'read_text', name: 'Read Text', category: 'messaging',
    icon: 'FileText', color: '244 114 182',
    description: 'Reads text from a message source.',
    inputs: { source: { label: 'Source', type: 'text', placeholder: '{{message}}', required: true } },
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

/* ========================================================================
   Workflow trigger — how the Shortcut gets started on the iPhone.
   A Shortcut itself has no trigger: anything other than "manual" lives in
   an iOS Personal Automation that runs the Shortcut.
   ======================================================================== */

export type StudioTriggerKind = 'manual' | 'arrive' | 'leave' | 'time' | 'battery' | 'wifi' | 'app' | 'nfc';

export interface StudioTrigger {
  kind: StudioTriggerKind;
  label: string;
  config?: Record<string, any>;
}

export const TRIGGER_KIND_OPTIONS: { kind: StudioTriggerKind; label: string; automation: string; hint: string }[] = [
  { kind: 'manual', label: 'Run manually', automation: '', hint: 'Runs when you tap the Shortcut in the Shortcuts app, from the Home Screen or via Siri. No Personal Automation needed.' },
  { kind: 'arrive', label: 'Arrive at a place', automation: 'Arrive', hint: 'Needs a Personal Automation with the “Arrive” trigger (e.g. your home address) that runs this Shortcut.' },
  { kind: 'leave', label: 'Leave a place', automation: 'Leave', hint: 'Needs a Personal Automation with the “Leave” trigger that runs this Shortcut.' },
  { kind: 'time', label: 'Time of day', automation: 'Time of Day', hint: 'Needs a Personal Automation with the “Time of Day” trigger (set the time and repeat) that runs this Shortcut.' },
  { kind: 'battery', label: 'Battery level', automation: 'Battery Level', hint: 'Needs a Personal Automation with the “Battery Level” trigger that runs this Shortcut.' },
  { kind: 'wifi', label: 'Joins a Wi-Fi network', automation: 'Wi-Fi', hint: 'Needs a Personal Automation with the “Wi-Fi” trigger (choose the network) that runs this Shortcut.' },
  { kind: 'app', label: 'An app is opened', automation: 'App', hint: 'Needs a Personal Automation with the “App” trigger (choose the app, “Is Opened”) that runs this Shortcut.' },
  { kind: 'nfc', label: 'NFC tag scanned', automation: 'NFC', hint: 'Needs a Personal Automation with the “NFC” trigger — scan your tag once to register it — that runs this Shortcut.' },
];

export const DEFAULT_TRIGGER: StudioTrigger = { kind: 'manual', label: 'Run manually', config: {} };

export function triggerKindOption(kind: StudioTriggerKind) {
  return TRIGGER_KIND_OPTIONS.find((t) => t.kind === kind) || TRIGGER_KIND_OPTIONS[0];
}

/**
 * Best-effort trigger detection from the user's prompt / the assistant's note.
 * Only fires when the text clearly describes a Personal Automation trigger,
 * so a plain "do X" request keeps the manual trigger.
 */
export function inferTriggerFromText(prompt: string, note = ''): StudioTrigger | null {
  const hay = `${prompt}\n${note}`.toLowerCase();
  const mentionsAutomation = /personal automation|tự động hoá cá nhân|tự động hóa cá nhân/.test(hay);
  const tests: { kind: StudioTriggerKind; label: string; re: RegExp }[] = [
    { kind: 'arrive', label: 'Arrive at Home', re: /arrive|arriving|get home|đến nhà|về nhà|tới nhà/ },
    { kind: 'leave', label: 'Leave Home', re: /leave|leaving|rời nhà|rời khỏi|khi đi khỏi/ },
    { kind: 'battery', label: 'Battery Level', re: /battery|pin (yếu|xuống|dưới|thấp)|mức pin/ },
    { kind: 'time', label: 'Time of Day', re: /every (morning|day|evening|night)|each morning|daily at|every day at|\b\d{1,2}(:\d{2})?\s?(am|pm)\b|mỗi (sáng|ngày|tối)|hàng ngày|thời gian trong ngày|time of day/ },
    { kind: 'wifi', label: 'Joins Wi-Fi', re: /connect(s|ed)? to (the )?wi-?fi|joins? (the )?wi-?fi|kết nối wi-?fi/ },
    { kind: 'nfc', label: 'NFC Tag', re: /\bnfc\b|thẻ nfc/ },
    { kind: 'app', label: 'App Opened', re: /when i open|opens? the app|app is opened|khi (tôi )?mở (app|ứng dụng)/ },
  ];
  for (const t of tests) {
    if (t.re.test(hay) && (mentionsAutomation || t.re.test(prompt.toLowerCase()))) {
      return { kind: t.kind, label: t.label, config: {} };
    }
  }
  return null;
}

export interface StudioWorkflow {
  id: string;
  name: string;
  description: string;
  trigger?: StudioTrigger;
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
    trigger: { ...DEFAULT_TRIGGER },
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

export function setWorkflowTrigger(state: StudioState, trigger: StudioTrigger): StudioState {
  const next = pushHistory(state);
  next.workflow.trigger = { ...trigger, config: { ...(trigger.config || {}) } };
  next.workflow.updatedAt = nowIso();
  return next;
}

/* ========================================================================
   Serialisation — Studio workflow <-> the `actions` array stored on a
   Shortcut record (server accepts {type,name,config,description}[], max 60).
   The trigger is NOT part of workflow.actions in the editor; when saving we
   prepend it as a {type:'trigger'} element so My Shortcuts / ShortcutEdit
   can show how the Shortcut is started.
   ======================================================================== */

export interface SerializedShortcutAction {
  type: string;
  name: string;
  config: Record<string, any>;
  description: string;
}

export function serializeWorkflowActions(workflow: StudioWorkflow): SerializedShortcutAction[] {
  const out: SerializedShortcutAction[] = [];
  const trigger = workflow.trigger;
  if (trigger && trigger.kind !== 'manual') {
    out.push({
      type: 'trigger',
      name: trigger.label || triggerKindOption(trigger.kind).label,
      config: { kind: trigger.kind, ...(trigger.config || {}) },
      description: triggerKindOption(trigger.kind).hint,
    });
  }
  for (const a of workflow.actions) {
    const def = ACTION_MAP[a.type];
    out.push({
      type: a.type,
      name: a.name,
      config: { ...(a.config || {}) },
      description: def?.description || '',
    });
  }
  return out.slice(0, 60);
}

/** One-line summary of an action's main configuration, shown on its node. */
export function summarizeActionConfig(action: StudioAction): string {
  const c = action.config || {};
  switch (action.type) {
    case 'set_wifi': return `Turn Wi-Fi ${c.Mode === 'Off' ? 'Off' : 'On'}`;
    case 'set_airplane_mode': return `Airplane Mode ${c.Mode === 'On' ? 'On' : 'Off'}`;
    case 'show_notification': {
      const body = String(c.NotificationActionBody || '').trim();
      const title = String(c.NotificationActionTitle || '').trim();
      if (body) return `"${body}"`;
      if (title) return `"${title}"`;
      return 'No notification text yet';
    }
    case 'wait': return `Wait ${c.seconds ?? 5}s`;
    case 'if': return String(c.condition || 'No condition yet');
    case 'set_low_power_mode': return c.enabled === false ? 'Low Power Mode Off' : 'Low Power Mode On';
    case 'set_brightness': return `Brightness ${c.level ?? 50}%`;
    case 'set_volume': return `Volume ${c.level ?? 50}%`;
    case 'open_app': return c.appName ? `Open ${c.appName}` : 'Choose an app';
    case 'open_url': case 'open_safari': return String(c.url || 'No URL yet');
    case 'text': return String(c.content || 'Empty text');
    case 'speak_text': return String(c.text || 'Nothing to speak yet');
    default: {
      const first = Object.entries(c).find(([, v]) => v !== '' && v !== null && v !== undefined);
      if (!first) return ACTION_MAP[action.type]?.description || '';
      const v = typeof first[1] === 'object' ? JSON.stringify(first[1]) : String(first[1]);
      return v.length > 60 ? `${v.slice(0, 57)}…` : v;
    }
  }
}

/* ========================================================================
   Compatibility checker — pure functions over the workflow state.
   Statuses: supported / setup (Requires Setup) / unsupported / invalid
   (Invalid Configuration). "All good" is only true when nothing is
   unsupported or invalid — never while errors remain.
   ======================================================================== */

export type CompatStatus = 'supported' | 'setup' | 'unsupported' | 'invalid';

export interface CompatIssue {
  /** StudioAction id, or 'trigger' for the trigger node, or null for workflow-level items. */
  nodeKey: string | null;
  actionName: string;
  status: CompatStatus;
  message: string;
}

export interface CompatibilityReport {
  total: number;
  supported: number;
  setup: number;
  unsupported: number;
  invalid: number;
  allGood: boolean;
  issues: CompatIssue[];
  permissions: string[];
  setupRequirements: string[];
}

const PERMISSION_BY_TYPE: Record<string, string> = {
  get_current_location: 'Location access (for Get Current Location)',
  show_notification: 'Notifications permission for the Shortcuts app',
  send_message: 'Messages access (to send messages)',
  create_message: 'Messages access (to draft messages)',
  find_messages: 'Messages access (to read message history)',
  get_clipboard: 'Clipboard access (iOS asks when the Shortcut reads the clipboard)',
  set_wifi: 'Wi-Fi control permission',
  set_airplane_mode: 'Airplane Mode control permission',
};

/** Labels of required config fields that are still empty for one action. */
export function missingRequiredFields(action: StudioAction): string[] {
  const def = ACTION_MAP[action.type];
  if (!def) return [];
  const missing: string[] = [];
  for (const [key, input] of Object.entries(def.inputs)) {
    if (!input.required) continue;
    const v = action.config?.[key];
    if (v === undefined || v === null || (typeof v === 'string' && v.trim() === '')) missing.push(input.label || key);
  }
  // Number fields holding a non-number are invalid too.
  for (const [key, input] of Object.entries(def.inputs)) {
    if (input.type !== 'number') continue;
    const v = action.config?.[key];
    if (v !== undefined && v !== null && v !== '' && Number.isNaN(Number(v))) missing.push(`${input.label || key} (must be a number)`);
  }
  return missing;
}

export function actionCompatStatus(action: StudioAction): CompatStatus {
  const def = ACTION_MAP[action.type];
  if (!def || def.compatibility === 'unsupported') return 'unsupported';
  if (missingRequiredFields(action).length > 0) return 'invalid';
  if (def.compatibility === 'api' || def.compatibility === 'permission') return 'setup';
  return 'supported';
}

export function checkCompatibility(workflow: StudioWorkflow): CompatibilityReport {
  const issues: CompatIssue[] = [];
  const permissions = new Set<string>();
  const setupRequirements = new Set<string>();
  let supported = 0, setup = 0, unsupported = 0, invalid = 0;

  for (const action of workflow.actions) {
    const def = ACTION_MAP[action.type];
    const status = actionCompatStatus(action);
    if (status === 'supported') supported++;
    if (status === 'setup') setup++;
    if (status === 'unsupported') unsupported++;
    if (status === 'invalid') invalid++;

    if (!def) {
      issues.push({ nodeKey: action.id, actionName: action.name, status: 'unsupported', message: `“${action.type}” is not in the Action Registry — the AI may have invented it. Remove it or replace it with a library action.` });
      continue;
    }
    if (def.compatibility === 'unsupported') {
      issues.push({ nodeKey: action.id, actionName: action.name, status: 'unsupported', message: def.reason || 'This action is not supported on iOS.' });
    }
    const missing = missingRequiredFields(action);
    if (missing.length > 0) {
      issues.push({ nodeKey: action.id, actionName: action.name, status: 'invalid', message: `Missing required configuration: ${missing.join(', ')}.` });
    }
    if (def.compatibility === 'api') {
      setupRequirements.add(`“${action.name}” needs an external API / provider configured (API key or webhook URL) before it can run on the iPhone.`);
    }
    if (def.compatibility === 'permission' && def.reason) {
      setupRequirements.add(def.reason);
    }
    const perm = PERMISSION_BY_TYPE[action.type];
    if (perm) permissions.add(perm);
    else if (def.compatibility === 'permission') permissions.add(`Permission required for “${action.name}”`);
  }

  const trigger = workflow.trigger;
  if (trigger && trigger.kind !== 'manual') {
    const opt = triggerKindOption(trigger.kind);
    setupRequirements.add(`Create a Personal Automation in the Shortcuts app (“${opt.automation}” trigger) that runs this Shortcut — a Shortcut cannot start itself this way.`);
    issues.push({ nodeKey: 'trigger', actionName: 'Trigger', status: 'setup', message: opt.hint });
  }
  if (workflow.actions.length === 0) {
    issues.push({ nodeKey: null, actionName: 'Workflow', status: 'invalid', message: 'The workflow has no actions yet — add at least one action before exporting.' });
    invalid++;
  }

  return {
    total: workflow.actions.length,
    supported, setup, unsupported, invalid,
    allGood: unsupported === 0 && invalid === 0 && workflow.actions.length > 0,
    issues,
    permissions: [...permissions],
    setupRequirements: [...setupRequirements],
  };
}

/* ========================================================================
   Installation Guide — steps generated from the actual workflow data.
   ======================================================================== */

export function buildInstallationGuide(workflow: StudioWorkflow): string[] {
  const steps: string[] = [];
  const name = workflow.name || 'My Shortcut';
  steps.push('Open the Shortcuts app on your iPhone.');
  steps.push(`Tap + to create a new Shortcut and name it exactly “${name}” (the name must match this workflow).`);
  workflow.actions.forEach((action, i) => {
    const summary = summarizeActionConfig(action);
    steps.push(`Add Action ${i + 1}: search for “${action.name}” and add it${summary ? ` — set it to: ${summary}` : ''}.`);
  });
  const trigger = workflow.trigger;
  if (trigger && trigger.kind !== 'manual') {
    const opt = triggerKindOption(trigger.kind);
    steps.push(`Go to the Automation tab and tap + → Create Personal Automation → choose “${opt.automation}”.`);
    steps.push(`Configure the ${opt.automation} trigger (${trigger.label}), then add the “Run Shortcut” action and select “${name}”. Turn off “Ask Before Running” if iOS offers it and you want it to run unattended.`);
  }
  steps.push('Run the Shortcut once manually and allow any permissions iOS asks for (notifications, location, Wi-Fi control…).');
  steps.push('Use Test Run in this Studio to review the simulated flow — it does not execute anything on the iPhone itself.');
  return steps;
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

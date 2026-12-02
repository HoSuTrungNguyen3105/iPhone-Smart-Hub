/**
 * Single source of truth (server side) for node types and iOS capability
 * classification. The client keeps a mirrored copy in client/src/lib/catalog.ts.
 */
export const NODE_TYPES = [
  'trigger',
  'condition',
  'ai',
  'shortcut',
  'http',
  'web',
  'notification',
  'data',
  'delay',
  'output',
  'unsupported',
];

export const SUPPORT_LEVELS = ['web', 'shortcuts', 'api', 'permission', 'unsupported'];

export const SUPPORT_LABELS = {
  web: 'Web Supported',
  shortcuts: 'Apple Shortcuts Required',
  api: 'API Required',
  permission: 'User Permission Required',
  unsupported: 'Unsupported',
};

export const TRIGGER_KINDS = ['manual', 'schedule', 'shortcut', 'webhook', 'device-event'];

/**
 * Honest capability classification. The browser (Safari / PWA) cannot read the
 * battery continuously, toggle Wi-Fi, read notifications, run in the background,
 * etc. Those need an iOS Shortcuts Personal Automation or are unsupported.
 */
export function classify(node) {
  const c = node.config || {};
  switch (node.type) {
    case 'trigger':
      switch (c.triggerKind) {
        case 'manual':
          return 'web';
        case 'schedule':
          return 'api'; // needs a server scheduler / n8n (not wired in Phase 1)
        case 'shortcut':
          return 'shortcuts';
        case 'webhook':
          return 'api';
        case 'device-event':
          return 'shortcuts'; // iOS Personal Automation -> calls the webhook
        default:
          return 'web';
      }
    case 'condition':
      return 'web';
    case 'ai':
      return 'api';
    case 'shortcut':
      return 'shortcuts';
    case 'http':
      return 'api';
    case 'web':
      return 'web';
    case 'notification':
      return c.channel === 'in-app' ? 'web' : 'permission';
    case 'data':
      return 'web';
    case 'delay':
      return 'web';
    case 'output':
      return c.destination === 'clipboard' ? 'permission' : 'web';
    case 'unsupported':
      return 'unsupported';
    default:
      return 'unsupported';
  }
}

export function defaultConfig(type) {
  switch (type) {
    case 'trigger':
      return { triggerKind: 'manual', schedule: '' };
    case 'condition':
      return { expression: '', demoOutcome: 'true' };
    case 'ai':
      return { prompt: 'Summarize the input in 3 bullet points.' };
    case 'shortcut':
      return { shortcutName: '', input: '' };
    case 'http':
      return { method: 'GET', url: '', body: '' };
    case 'web':
      return { url: '' };
    case 'notification':
      return { title: '', message: '', channel: 'shortcut' };
    case 'data':
      return { operation: 'format', expression: '' };
    case 'delay':
      return { seconds: 5 };
    case 'output':
      return { destination: 'in-app' };
    case 'unsupported':
      return { reason: '', alternative: '' };
    default:
      return {};
  }
}

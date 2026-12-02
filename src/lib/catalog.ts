import {
  Zap, GitBranch, Sparkles, Smartphone, Globe, Bell, Database, Timer, FlagTriangleRight, Ban, Link2,
} from 'lucide-react';
import type { NodeType, SupportLevel, WFNode } from './types';

export const SUPPORT: Record<SupportLevel, { label: string; short: string; tone: string; hint: string }> = {
  web: { label: 'Web Supported', short: 'Web', tone: 'good', hint: 'Works in the browser / PWA.' },
  shortcuts: { label: 'Apple Shortcuts Required', short: 'Shortcuts', tone: 'info', hint: 'Must run through an Apple Shortcut on the iPhone.' },
  api: { label: 'API Required', short: 'API', tone: 'warn', hint: 'Needs an external API / key; the browser may be blocked by CORS.' },
  permission: { label: 'User Permission Required', short: 'Permission', tone: 'warn', hint: 'iOS asks the user to allow it.' },
  unsupported: { label: 'Unsupported', short: 'Unsupported', tone: 'bad', hint: 'Not possible from a web app on iOS.' },
};

export interface NodeMeta {
  label: string;
  icon: typeof Zap;
  color: string; // css rgb triplet var or literal
  blurb: string;
}
export const NODE_META: Record<NodeType, NodeMeta> = {
  trigger: { label: 'Trigger', icon: Zap, color: 'var(--accent)', blurb: 'What starts the workflow' },
  condition: { label: 'Condition', icon: GitBranch, color: 'var(--warn)', blurb: 'Branch on true / false' },
  ai: { label: 'AI Processing', icon: Sparkles, color: '167 139 250', blurb: 'Summarize, translate, extract' },
  shortcut: { label: 'Apple Shortcut', icon: Smartphone, color: 'var(--info)', blurb: 'Run a Shortcut via URL scheme' },
  http: { label: 'HTTP / API', icon: Link2, color: '251 146 60', blurb: 'Call an external API' },
  web: { label: 'Web Action', icon: Globe, color: '56 189 248', blurb: 'Open a page in the browser' },
  notification: { label: 'Notification', icon: Bell, color: '244 114 182', blurb: 'Notify through a Shortcut' },
  data: { label: 'Data Processing', icon: Database, color: '148 163 184', blurb: 'Extract / format / filter' },
  delay: { label: 'Delay', icon: Timer, color: '148 163 184', blurb: 'Wait before continuing' },
  output: { label: 'Output', icon: FlagTriangleRight, color: 'var(--good)', blurb: 'Where the result goes' },
  unsupported: { label: 'Unsupported', icon: Ban, color: 'var(--bad)', blurb: 'Cannot be done from iOS web' },
};

export const TRIGGER_KINDS = [
  { v: 'manual', l: 'Manual (button in dashboard)' },
  { v: 'schedule', l: 'Schedule (runs while this tab is open)' },
  { v: 'shortcut', l: 'Shortcut opens the trigger URL' },
  { v: 'webhook', l: 'Webhook / API call (needs a backend)' },
  { v: 'device-event', l: 'iOS Personal Automation (battery, location…)' },
];
export const TRIGGER_KIND_VALUES = TRIGGER_KINDS.map((t) => t.v);

export function defaultConfig(type: NodeType): Record<string, any> {
  switch (type) {
    case 'trigger': return { triggerKind: 'manual', schedule: '', event: '' };
    case 'condition': return { expression: '', demoOutcome: 'true' };
    case 'ai': return { prompt: 'Summarize the input in 3 bullet points.' };
    case 'shortcut': return { shortcutName: '', input: '' };
    case 'http': return { method: 'GET', url: '', body: '' };
    case 'web': return { url: '' };
    case 'notification': return { title: '', message: '', channel: 'shortcut' };
    case 'data': return { operation: 'format', expression: '' };
    case 'delay': return { seconds: 5 };
    case 'output': return { destination: 'in-app' };
    case 'unsupported': return { reason: '', alternative: '' };
  }
}

/** Client-side feasibility check. There is no server; this is the authoritative classifier. */
export function classify(n: Pick<WFNode, 'type' | 'config'>): SupportLevel {
  const c = n.config || {};
  switch (n.type) {
    case 'trigger':
      return ({ manual: 'web', schedule: 'web', shortcut: 'shortcuts', webhook: 'api', 'device-event': 'shortcuts' } as Record<string, SupportLevel>)[c.triggerKind] ?? 'web';
    case 'condition': case 'web': case 'data': case 'delay': return 'web';
    case 'ai': case 'http': return 'api';
    case 'shortcut': return 'shortcuts';
    case 'notification': return c.channel === 'in-app' ? 'web' : 'permission';
    case 'output': return c.destination === 'clipboard' ? 'permission' : 'web';
    default: return 'unsupported';
  }
}

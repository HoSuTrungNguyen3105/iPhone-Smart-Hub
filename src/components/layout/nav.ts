import {
  LayoutDashboard, BarChart3, ScrollText, MessageSquare, Wand2, Plug, Smartphone, Workflow, History, SlidersHorizontal,
  ClipboardList, Vault, StickyNote, LayoutGrid, MonitorSmartphone, KeyRound, Settings,
} from 'lucide-react';

export interface NavItem { to: string; label: string; icon: typeof Settings; phase2?: boolean; blurb?: string }
export interface NavGroup { title: string; items: NavItem[] }

export const NAV: NavGroup[] = [
  { title: 'Overview', items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/activity', label: 'Activity Logs', icon: ScrollText },
  ] },
  { title: 'AI Center', items: [
    { to: '/assistant', label: 'AI Assistant', icon: MessageSquare },
    { to: '/composer', label: 'AI Action Composer', icon: Wand2 },
    { to: '/integrations', label: 'AI Integrations', icon: Plug },
  ] },
  { title: 'Automation', items: [
    { to: '/shortcuts', label: 'My Shortcuts', icon: Smartphone },
    { to: '/workflows', label: 'Workflow Studio', icon: Workflow },
    { to: '/history', label: 'Automation History', icon: History },
    { to: '/triggers', label: 'Triggers & Rules', icon: SlidersHorizontal, phase2: true, blurb: 'Central management of triggers (schedules, webhooks, iOS Personal Automations) and rules across workflows.' },
  ] },
  { title: 'Personal Tools', items: [
    { to: '/clipboard', label: 'Clipboard AI', icon: ClipboardList, phase2: true, blurb: 'Paste text, then summarize, translate, analyze or extract data with AI. Works only on content the user pastes: iOS does not allow background clipboard reading.' },
    { to: '/vault', label: 'Secret Vault', icon: Vault, phase2: true, blurb: 'Client-side AES-GCM encryption with the Web Crypto API; keys never leave the browser.' },
    { to: '/notes', label: 'Notes & Tasks', icon: StickyNote, phase2: true, blurb: 'Notes and tasks with priority, deadlines and AI summaries.' },
    { to: '/widgets', label: 'Widget Builder', icon: LayoutGrid, phase2: true, blurb: 'Add, remove, reorder and resize dashboard widgets.' },
  ] },
  { title: 'System', items: [
    { to: '/device', label: 'Device Connection', icon: MonitorSmartphone, phase2: true, blurb: 'Guided iPhone connection, Shortcut generator and reachability checks. The setup guide already exists in the README (docs/IPHONE.md).' },
    { to: '/api-config', label: 'API Configuration', icon: KeyRound, phase2: true, blurb: 'Dedicated API/webhook configuration screen. In Phase 1 the webhook token lives in Settings > Security.' },
    { to: '/settings', label: 'Settings', icon: Settings },
  ] },
];

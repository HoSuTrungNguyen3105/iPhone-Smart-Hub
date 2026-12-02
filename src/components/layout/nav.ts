import {
  LayoutDashboard, BarChart3, ScrollText, MessageSquare, Wand2, Plug, Smartphone, Workflow, History, SlidersHorizontal,
  ClipboardList, Vault, StickyNote, LayoutGrid, MonitorSmartphone, KeyRound, Settings,
} from 'lucide-react';

export interface NavItem { to: string; label: string; icon: typeof Settings; blurb?: string }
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
    { to: '/history', label: 'Automation History', icon: History },,
    { to: '/triggers', label: 'Triggers & Rules', icon: SlidersHorizontal },
  ] },
  { title: 'Personal Tools', items: [
    { to: '/clipboard', label: 'Clipboard AI', icon: ClipboardList },
    { to: '/vault', label: 'Secret Vault', icon: Vault },
    { to: '/notes', label: 'Notes & Tasks', icon: StickyNote },
    { to: '/widgets', label: 'Widget Builder', icon: LayoutGrid },
  ] },
  { title: 'System', items: [
    { to: '/device', label: 'Device Connection', icon: MonitorSmartphone },
    { to: '/api-config', label: 'API Configuration', icon: KeyRound },
    { to: '/settings', label: 'Settings', icon: Settings },
  ] },
];

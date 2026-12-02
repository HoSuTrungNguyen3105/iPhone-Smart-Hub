export type Source = 'demo' | 'user';
export type SupportLevel = 'web' | 'shortcuts' | 'api' | 'permission' | 'unsupported';
export type NodeType =
  | 'trigger' | 'condition' | 'ai' | 'shortcut' | 'http' | 'web'
  | 'notification' | 'data' | 'delay' | 'output' | 'unsupported';

export interface Shortcut {
  id: string;
  name: string;
  category: string;
  description: string;
  status: 'active' | 'inactive';
  favorite: boolean;
  inputTemplate: string;
  runCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  source: Source;
}
export type ShortcutInput = Pick<Shortcut, 'name' | 'category' | 'description' | 'status' | 'favorite' | 'inputTemplate'>;

export interface WFNode {
  id: string;
  type: NodeType;
  label: string;
  config: Record<string, any>;
  note?: string;
  position: { x: number; y: number };
  support?: SupportLevel;
}
export interface WFEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  label?: string;
}
export interface Workflow {
  id: string;
  name: string;
  description: string;
  status: 'draft' | 'active' | 'archived';
  nodes: WFNode[];
  edges: WFEdge[];
  generatedBy?: string;
  prompt?: string;
  createdAt: string;
  updatedAt: string;
  source: Source;
}
export type WorkflowDraft = Pick<Workflow, 'name' | 'description' | 'status' | 'nodes' | 'edges'> & Partial<Pick<Workflow, 'generatedBy' | 'prompt'>>;

export interface ExecStep {
  nodeId: string;
  label: string;
  type: NodeType;
  support?: SupportLevel;
  status: 'simulated' | 'live' | 'needs-device' | 'skipped' | 'failed';
  output: string;
  error?: string;
  url?: string;
  ms: number;
}
export interface Execution {
  id: string;
  workflowId: string;
  workflowName: string;
  startedAt: string;
  durationMs: number;
  status: 'success' | 'failed' | 'running';
  mode: string;
  trigger: string;
  steps: ExecStep[];
  error: string;
  result: string;
  source: Source;
}

export interface Analysis {
  counts: Record<string, number>;
  unsupported: { id: string; label: string; reason: string }[];
  deployment: string[];
}
export interface GenerateResult {
  workflow: WorkflowDraft;
  generatedBy: string;
  usedAI: boolean;
  prompt: string;
  analysis: Analysis;
}

export interface Activity {
  id: string;
  ts: string;
  type: string;
  message: string;
  meta: Record<string, any>;
  source: Source;
}
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  ts: string;
  offline?: boolean;
  error?: boolean;
  provider?: string;
  model?: string;
}
export interface Conversation {
  id: string;
  title: string;
  providerId: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  source: Source;
}
export interface ConversationSummary extends Omit<Conversation, 'messages'> {
  messageCount: number;
  preview: string;
}

export interface Provider {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  model: string;
  baseUrl: string;
  suggestions: string[];
  hasKey: boolean;
  keySource: 'env' | 'stored' | 'none';
  keyLast4: string;
  status: 'untested' | 'connected' | 'error';
  lastTestedAt: string | null;
  lastError: string;
  isDefault: boolean;
}

export interface Settings {
  theme: 'dark' | 'light' | 'system';
  timezone: string;
  defaultProvider: string;
  liveAIInDemo: boolean;
  displayName: string;
}

export interface Meta {
  storage: 'file' | 'mongodb';
  nodeTypes: NodeType[];
  supportLabels: Record<SupportLevel, string>;
  demo: Record<string, number>;
  hasDemo: boolean;
  publicUrl: string;
}

export interface DayPoint {
  date: string;
  aiRequests: number;
  execSuccess: number;
  execFailed: number;
  shortcutRuns: number;
}
export interface Analytics {
  range: number;
  timezone: string;
  days: DayPoint[];
  shortcutUsage: { name: string; count: number }[];
  demo: { aiRequests: number; executions: number; shortcutRuns: number };
  hasDemo: boolean;
}

export interface StatBlock {
  value: number;
  demo: number;
  delta: number | null;
  total?: number;
  spark?: number[];
}
export interface Dashboard {
  stats: { shortcuts: StatBlock; workflows: StatBlock; aiRequests: StatBlock; tasksCompleted: StatBlock };
  recentActivities: Activity[];
  favoriteShortcuts: Shortcut[];
  recentWorkflows: (Omit<Workflow, 'nodes' | 'edges'> & { nodeCount: number })[];
  recentConversations: (Omit<ConversationSummary, 'messageCount'>)[];
  aiUsage: {
    providers: { id: string; name: string; status: string; isDefault: boolean; model: string }[];
    defaultProvider: string | null;
    requests30d: number;
    failed30d: number;
  };
  analytics14: DayPoint[];
}

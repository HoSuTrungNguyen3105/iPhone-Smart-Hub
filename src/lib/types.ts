export type Source = 'demo' | 'user';
export type SupportLevel = 'web' | 'shortcuts' | 'api' | 'permission' | 'unsupported';
export type NodeType =
  | 'trigger' | 'condition' | 'ai' | 'shortcut' | 'http' | 'web'
  | 'notification' | 'data' | 'delay' | 'output' | 'unsupported';

/** One action step of a Shortcut, as composed by the AI Assistant / Studio. */
export interface ShortcutAction {
  type: string;
  name: string;
  config: Record<string, any>;
  description?: string;
}

export interface Shortcut {
  id: string;
  name: string;
  category: string;
  description: string;
  status: 'active' | 'inactive';
  favorite: boolean;
  inputTemplate: string;
  hotkey: string;
  actions?: ShortcutAction[];
  runCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
  source: Source;
}

export type ShortcutInput = Pick<Shortcut, 'name' | 'category' | 'description' | 'status' | 'favorite' | 'inputTemplate' | 'hotkey' | 'actions'>;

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
  keySource: 'env' | 'none';
  envVar: string;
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
  liveHttpInRuns: boolean;
  browserNotifications: boolean;
  displayName: string;
}

export interface Meta {
  storage: string; // 'mongodb' | 'file' (phía server)
  nodeTypes: NodeType[];
  triggerKinds?: string[];
  supportLevels?: SupportLevel[];
  supportLabels: Record<SupportLevel, string>;
  demo: Record<string, number>;
  hasDemo: boolean;
  publicUrl: string;
  mode?: string;
}

export interface DayPoint {
  date: string;
  aiRequests: number;
  execSuccess: number;
  execFailed: number;
  shortcutRuns: number;
  tasksCompleted: number;
}
export interface Analytics {
  range: number;
  timezone: string;
  days: DayPoint[];
  shortcutUsage: { name: string; count: number }[];
  demo: { aiRequests: number; executions: number; shortcutRuns: number; tasksCompleted: number };
  hasDemo: boolean;
}

export interface StatBlock {
  value: number;
  demo: number;
  delta: number | null;
  total?: number;
  spark?: number[];
}
export interface Usage {
  id: string;
  ts: string;
  providerId: string;
  kind: string;
  ok: boolean;
  source: Source;
}

export interface ProviderDoc {
  id: string;
  name: string;
  enabled: boolean;
  model: string;
  baseUrl: string;
  status: 'untested' | 'connected' | 'error';
  lastTestedAt: string | null;
  lastError: string;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------ Phase 2 ------------------------------ */

export type TriggerKind = 'manual' | 'schedule' | 'shortcut' | 'webhook' | 'device-event';
export type ScheduleType = 'daily' | 'interval' | 'once';

export interface TriggerSchedule {
  type: ScheduleType;
  time: string;        // HH:MM for daily
  everyMinutes: number; // for interval
  at: string;          // ISO datetime for once
}

export interface TriggerRule {
  id: string;
  name: string;
  workflowId: string;
  kind: TriggerKind;
  enabled: boolean;
  schedule: TriggerSchedule;
  event: string;
  lastRunAt: string | null;
  lastStatus: 'success' | 'failed' | null;
  lastError: string;
  runCount: number;
  createdAt: string;
  updatedAt: string;
  source: Source;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  source: Source;
}

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'doing' | 'done';

export interface Task {
  id: string;
  title: string;
  notes: string;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  source: Source;
}

export type WidgetType =
  | 'clock' | 'weather' | 'tasks' | 'calendar' | 'assistant'
  | 'shortcuts' | 'activity' | 'notes' | 'quick' | 'chart' | 'workflows' | 'device';
export type WidgetSize = 'sm' | 'md' | 'lg';

export interface WidgetConfig {
  id: string;
  type: WidgetType;
  size: WidgetSize;
  visible: boolean;
  order: number;
}

export interface ClipboardEntry {
  id: string;
  action: string;
  input: string;
  output: string;
  engine: string;
  createdAt: string;
}

export interface VaultPayload {
  ciphertext: string;
  iv: string;
  salt: string;
  iterations: number;
  version: 1;
}

export interface VaultEntry {
  id: string;
  /** Encrypted JSON: { title, body } */
  payload: VaultPayload;
  createdAt: string;
  updatedAt: string;
}

export interface VaultCheck {
  payload: VaultPayload;
  createdAt: string;
}

export interface DeviceProfile {
  name: string;
  lastConnectedAt: string | null;
  notes: string;
}

export interface LocalProfile {
  email: string;
  passcodeHash: string;
  passcodeSalt: string;
  createdAt: string;
}

export interface LocalMeta {
  seeded: boolean;
  createdAt: string;
  runToken: string;
  schedulerStartedAt: string | null;
}

export interface AiCompleteResult {
  text: string;
  provider: string;
  model: string;
  usedAI: boolean;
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

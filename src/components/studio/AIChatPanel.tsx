import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, Sparkles, Bot, User, AlertTriangle, RefreshCw, Check } from 'lucide-react';
import { api } from '../../lib/api';
import type { StudioAction, StudioTrigger } from '../../lib/studio';
import { createActionFromDef, ACTION_MAP, inferTriggerFromText } from '../../lib/studio';
import type { ShortcutAction } from '../../lib/types';
import { Spinner, Badge } from '../ui';
import { cx } from '../../lib/utils';
import { fetchProviderModels } from '../../lib/ai/client';
import { PROVIDER_CATALOG } from '../../lib/ai/providerCatalog';

export interface ShortcutAIContext {
  name: string;
  description: string;
  actions: ShortcutAction[];
}

export interface ShortcutAISuggestion {
  name: string;
  description: string;
  actions: ShortcutAction[];
}

interface AIChatPanelProps {
  workflow?: any;
  onGenerate?: (actions: StudioAction[]) => void;
  /** When set (Shortcut edit page), the panel chats about this shortcut instead of a Studio workflow. */
  shortcutContext?: ShortcutAIContext;
  /** When set, assistant replies with steps get an "Apply" button that fills the shortcut form. */
  onApplyShortcut?: (suggestion: ShortcutAISuggestion) => void;
  /** Called when the request clearly implies a Personal Automation trigger (arrive home, battery…). */
  onTriggerHint?: (trigger: StudioTrigger) => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  ts: string;
  note?: string;
  actions?: ShortcutAction[];
  shortcut?: { name: string; description: string };
}

const EXAMPLES = [
  'Every morning at 7 AM, play Spotify.',
  'When battery drops below 20%, show notification.',
  'When I arrive home, turn on Wi-Fi.',
  'Summarize shared URLs using AI.',
  'Read my new notifications aloud.',
];

const PROVIDER_OPTIONS: { id: string; name: string; envKey: string }[] = [
  { id: 'openai', name: 'OpenAI', envKey: 'VITE_OPENAI_API_KEY' },
  { id: 'anthropic', name: 'Claude', envKey: 'VITE_ANTHROPIC_API_KEY' },
  { id: 'gemini', name: 'Gemini', envKey: 'VITE_GEMINI_API_KEY' },
  { id: 'groq', name: 'Groq', envKey: 'VITE_GROQ_API_KEY' },
  { id: 'deepseek', name: 'DeepSeek', envKey: 'VITE_DEEPSEEK_API_KEY' },
  { id: 'ollama', name: 'Ollama (local)', envKey: 'VITE_OLLAMA_API_KEY' },
];

/** Default engine for the Shortcut AI Assistant (Nguyên's choice). */
const DEFAULT_PROVIDER_ID = 'groq';
const DEFAULT_MODEL = 'openai/gpt-oss-120b';

function providerName(id: string): string {
  return PROVIDER_OPTIONS.find((p) => p.id === id)?.name || PROVIDER_CATALOG.find((p) => p.id === id)?.name || id;
}

function configValue(v: any): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Step cards for one assistant reply: icon dot + action name + config label/value rows. */
function ActionSteps({ actions }: { actions: ShortcutAction[] }) {
  return (
    <div className="mt-2 space-y-1.5">
      {actions.map((a, i) => {
        const def = ACTION_MAP[a.type];
        const entries = Object.entries(a.config || {});
        return (
          <div key={i} className="rounded-md border border-line/60 bg-panel/60 px-2.5 py-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: `rgb(${def?.color || '167 139 250'})` }} />
              <span className="text-xs font-medium text-ink">{a.name || a.type}</span>
            </div>
            {a.description && <div className="mt-0.5 text-[11px] text-mute">{a.description}</div>}
            {entries.length > 0 && (
              <div className="mt-1.5 space-y-1">
                {entries.map(([k, v]) => (
                  <div key={k} className="flex items-baseline gap-2 text-[11px]">
                    <span className="shrink-0 text-mute">{k}</span>
                    <span className="min-w-0 flex-1 rounded border border-line/50 bg-raised/50 px-1.5 py-0.5 break-words text-ink">{configValue(v)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AIChatPanel({ workflow, onGenerate, shortcutContext, onApplyShortcut, onTriggerHint }: AIChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  // Engine actually used (from the last server reply; starts at the default).
  const [activeProvider, setActiveProvider] = useState(DEFAULT_PROVIDER_ID);
  const [activeModel, setActiveModel] = useState(DEFAULT_MODEL);
  const [offline, setOffline] = useState(false);
  // Model switcher (hidden until "Switch model" is pressed).
  const [showSwitcher, setShowSwitcher] = useState(false);
  const [overrideActive, setOverrideActive] = useState(false);
  const [switchProvider, setSwitchProvider] = useState(DEFAULT_PROVIDER_ID);
  const [selectedModel, setSelectedModel] = useState('');
  const [customModel, setCustomModel] = useState('');
  const [fetchedModels, setFetchedModels] = useState<{ id: string; name: string }[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const envKeyFor = (pid: string) => PROVIDER_OPTIONS.find((p) => p.id === pid)?.envKey || `VITE_${pid.toUpperCase()}_API_KEY`;

  useEffect(() => {
    if (!showSwitcher || !switchProvider) {
      setFetchedModels([]);
      return;
    }
    setFetchingModels(true);
    const entry = PROVIDER_CATALOG.find((p) => p.id === switchProvider);
    if (!entry) { setFetchingModels(false); return; }
    const envKey = envKeyFor(switchProvider);
    const apiKey = (import.meta.env as Record<string, string | undefined>)[envKey] || '';
    const rt = {
      id: entry.id,
      name: entry.name,
      kind: entry.kind,
      baseUrl: (entry.baseUrl || '').replace(/\/+$/, ''),
      model: entry.model,
      apiKey,
    };
    fetchProviderModels(rt)
      .then((models) => { setFetchedModels(models); })
      .catch(() => { setFetchedModels([]); })
      .finally(() => setFetchingModels(false));
  }, [showSwitcher, switchProvider]);

  const switchModelValue = customModel || selectedModel || '';
  const touchOverride = () => setOverrideActive(true);
  const resetOverride = () => {
    setOverrideActive(false);
    setSwitchProvider(DEFAULT_PROVIDER_ID);
    setSelectedModel('');
    setCustomModel('');
  };

  const send = useCallback(async () => {
    if (!input.trim() || busy) return;
    const userMsg = input.trim();
    const history = messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userMsg, ts: new Date().toISOString() }]);
    setBusy(true);

    try {
      const context: ShortcutAIContext | undefined = shortcutContext
        ? shortcutContext
        : workflow
          ? {
              name: workflow.name || '',
              description: workflow.description || '',
              actions: (workflow.actions || []).map((a: any) => ({ type: a.type, name: a.name, config: a.config || {}, description: '' })),
            }
          : undefined;
      const r = await api.post<{ text: string; note?: string; actions?: any[]; provider: string; model: string; shortcut?: { name: string; description: string } }>('/ai/compose-shortcut', {
        prompt: userMsg,
        providerId: overrideActive ? switchProvider || undefined : undefined,
        modelId: overrideActive ? switchModelValue || undefined : undefined,
        history,
        context,
      });

      const isOffline = r.provider === 'offline';
      setOffline(isOffline);
      if (!isOffline) {
        setActiveProvider(r.provider);
        setActiveModel(r.model);
      }
      const rawActions: ShortcutAction[] = (r.actions || []).map((a: any) => ({
        type: a.type || 'text',
        name: a.name || 'Action',
        config: a.config || {},
        description: a.description || '',
      }));
      const assistantContent = r.text || "I'm not sure how to help with that. Try describing what you want your Shortcut to do.";
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: assistantContent,
        ts: new Date().toISOString(),
        note: r.note || '',
        actions: rawActions,
        shortcut: r.shortcut,
      }]);

      if (onGenerate && rawActions.length > 0) {
        const newActions = rawActions.map((a) => {
          const mapDef = ACTION_MAP[a.type];
          if (mapDef) {
            return createActionFromDef({ ...mapDef, defaults: { ...mapDef.defaults, ...a.config } });
          }
          return createActionFromDef({
            id: a.type,
            name: a.name || a.type,
            category: 'ai',
            icon: 'Sparkles',
            color: '167 139 250',
            description: a.description || '',
            inputs: {},
            outputs: {},
            defaults: a.config || {},
            compatibility: 'api',
          });
        });
        // createActionFromDef drops the description text; keep the server-provided name.
        newActions.forEach((na, i) => { na.name = rawActions[i].name || na.name; });
        onGenerate(newActions);
        if (onTriggerHint) {
          const hinted = inferTriggerFromText(userMsg, r.note || '');
          if (hinted) onTriggerHint(hinted);
        }
      }
    } catch (e: any) {
      setMessages((prev) => [...prev, { role: 'assistant', content: e.message || 'Failed to generate. Please try again.', ts: new Date().toISOString() }]);
    } finally {
      setBusy(false);
    }
  }, [input, busy, messages, overrideActive, switchProvider, switchModelValue, workflow, shortcutContext, onGenerate, onTriggerHint]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="flex flex-col h-full border-r border-line/70 bg-panel">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="shrink-0 rounded-full bg-accent/10 p-1.5">
            <Sparkles size={14} className="text-accent" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-ink">AI Assistant</div>
            <div className="truncate text-[10px] text-mute">Describe your Shortcut</div>
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
          {offline ? (
            <Badge tone="mute">Offline engine</Badge>
          ) : (
            <Badge tone="accent"><span className="max-w-[180px] truncate">{providerName(activeProvider)} · {activeModel}</span></Badge>
          )}
          <button type="button" className="btn btn-ghost btn-sm shrink-0 whitespace-nowrap" onClick={() => setShowSwitcher((s) => !s)} aria-expanded={showSwitcher} title="Switch provider / model">
            <RefreshCw size={12} /> Switch model
          </button>
          {busy && <span className="flex items-center gap-1"><Spinner className="w-3 h-3" /> <span className="text-[10px] text-mute">Generating…</span></span>}
        </div>
      </div>

      {/* Model switcher — hidden until "Switch model" is pressed */}
      {showSwitcher && (
        <div className="border-b border-line/70 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <select className="field !w-auto !py-1.5 text-base md:text-xs" value={switchProvider} onChange={(e) => { setSwitchProvider(e.target.value); setSelectedModel(''); setCustomModel(''); touchOverride(); }} aria-label="AI provider">
              {PROVIDER_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <div className="flex items-center gap-2 min-w-[150px]">
              {fetchingModels ? <Spinner className="w-3 h-3" /> : null}
              <select className="field !w-auto !py-1.5 text-base md:text-xs flex-1" value={selectedModel} onChange={(e) => { setSelectedModel(e.target.value); setCustomModel(''); touchOverride(); }} aria-label="AI model">
                <option value="">{PROVIDER_CATALOG.find((p) => p.id === switchProvider)?.model || 'Default model'}</option>
                {fetchedModels.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                {(PROVIDER_CATALOG.find((p) => p.id === switchProvider)?.suggestions || []).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <label className="flex items-end gap-1 pb-0.5 text-[10px]">
                <input type="checkbox" checked={!!customModel} onChange={(e) => { if (!e.target.checked) setCustomModel(''); }} />
                Custom
              </label>
              {customModel ? (
                <input className="field !w-auto !py-1.5 text-base md:text-xs w-[110px]" value={customModel} onChange={(e) => { setSelectedModel(''); setCustomModel(e.target.value); touchOverride(); }} placeholder="model name" />
              ) : null}
            </div>
            {overrideActive && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetOverride}>Back to default ({providerName(DEFAULT_PROVIDER_ID)})</button>
            )}
          </div>
          <div className="mt-1.5 text-[10px] text-mute">
            Default is {providerName(DEFAULT_PROVIDER_ID)} · {DEFAULT_MODEL}. Anything you pick here is used from the next message on.
          </div>
        </div>
      )}

      {/* Conversation */}
      <div className="flex-1 overflow-y-auto p-4" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center text-mute text-sm">
            <Bot size={32} className="mb-2 opacity-50" />
            <p>Describe the Shortcut you want to build.</p>
            <p className="mt-2 text-[10px]">AI will generate Action blocks that appear in the editor on the right.</p>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={cx('mb-3 flex gap-3 max-w-[92%]', m.role === 'user' ? 'flex-row-reverse ml-auto' : '')}>
            <div className="shrink-0">
              {m.role === 'user' ? <User size={16} className="text-mute" /> : <Bot size={16} className="text-accent" />}
            </div>
            <div className={cx(
              'rounded-lg px-3 py-2 text-sm leading-relaxed break-words min-w-0',
              m.role === 'user' ? 'bg-accent text-accent-ink rounded-tr-none' : 'bg-raised text-ink rounded-tl-none'
            )}>
              <div>{m.content}</div>
              {m.role === 'assistant' && m.note && (
                <div className="mt-2 flex gap-2 rounded-md border border-line/60 bg-panel/60 px-2.5 py-2 text-xs text-ink">
                  <AlertTriangle size={14} className="mt-0.5 shrink-0 text-warn" />
                  <span>{m.note}</span>
                </div>
              )}
              {m.role === 'assistant' && m.actions && m.actions.length > 0 && (
                <ActionSteps actions={m.actions} />
              )}
              {m.role === 'assistant' && onApplyShortcut && m.actions && m.actions.length > 0 && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm mt-2"
                  onClick={() => onApplyShortcut({ name: m.shortcut?.name || '', description: m.shortcut?.description || '', actions: m.actions || [] })}
                >
                  <Check size={13} /> Apply to form
                </button>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex gap-3">
            <div className="shrink-0"><Bot size={16} className="text-accent" /></div>
            <div className="bg-raised rounded-lg px-3 py-2 text-sm text-mute animate-pulse">
              Thinking<span className="animate-dot">…</span>
            </div>
          </div>
        )}
      </div>

      {/* Examples */}
      <div className="border-t border-line/70 px-4 py-2">
        <div className="text-[10px] font-medium text-mute mb-2">Try asking:</div>
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              className="rounded border border-line/50 bg-raised/30 px-2 py-1 text-left text-[10px] text-mute hover:border-accent/50 hover:text-ink"
              onClick={() => { setInput(ex); inputRef.current?.focus(); }}
            >
              {ex.length > 40 ? ex.slice(0, 38) + '…' : ex}
            </button>
          ))}
        </div>
      </div>

      {/* Input */}
      <div className="border-t border-line/70 p-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 field resize-none min-h-[44px] max-h-[120px] text-base md:text-sm"
            placeholder="Describe your shortcut…"
            rows={1}
          />
          <button className="btn btn-sm min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0" disabled={busy || !input.trim()} onClick={send} aria-label="Send">
            <Send size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

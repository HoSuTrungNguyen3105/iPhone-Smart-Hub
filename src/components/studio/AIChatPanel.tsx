import { useCallback, useEffect, useRef, useState } from 'react';
import { Send, StopCircle, Sparkles, Bot, User, AlertTriangle, Copy } from 'lucide-react';
import { api } from '../../lib/api';
import type { StudioAction } from '../../lib/studio';
import { createActionFromDef } from '../../lib/studio';
import { Field, Spinner, Badge } from '../ui';
import { cx } from '../../lib/utils';
import { fetchProviderModels } from '../../lib/ai/client';
import { PROVIDER_CATALOG } from '../../lib/ai/providerCatalog';

interface AIChatPanelProps {
  workflow: any;
  onGenerate: (actions: StudioAction[]) => void;
}

const EXAMPLES = [
  'Every morning at 7 AM, play Spotify.',
  'When battery drops below 20%, enable Low Power Mode.',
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

export function AIChatPanel({ workflow, onGenerate }: AIChatPanelProps) {
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; content: string; ts: string }[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [providerId, setProviderId] = useState('');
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
    if (!providerId) {
      setFetchedModels([]); setSelectedModel(''); setCustomModel(''); return;
    }
    setFetchingModels(true);
    const entry = PROVIDER_CATALOG.find((p) => p.id === providerId);
    const envKey = envKeyFor(providerId);
    const apiKey = (import.meta.env as Record<string, string | undefined>)[envKey] || '';
    const rt = {
      id: entry!.id,
      name: entry!.name,
      kind: entry!.kind,
      baseUrl: (entry!.baseUrl || '').replace(/\/+$/, ''),
      model: entry!.model,
      apiKey,
    };
    fetchProviderModels(rt)
      .then((models) => { setFetchedModels(models); if (models.length && !selectedModel) setSelectedModel(models[0].id); })
      .catch((e) => { setFetchedModels([]); })
      .finally(() => setFetchingModels(false));
  }, [providerId]);

  const modelValue = selectedModel || customModel || '';
  const activeModelLabel = modelValue || (PROVIDER_CATALOG.find((p) => p.id === providerId)?.model || 'default');

  const send = useCallback(async () => {
    if (!input.trim() || busy) return;
    const userMsg = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userMsg, ts: new Date().toISOString() }]);
    setBusy(true);

    try {
      const r = await api.post<{ text: string; actions?: any[]; provider: string; model: string }>('/ai/compose-shortcut', {
        prompt: userMsg,
        providerId: providerId || undefined,
        modelId: modelValue || undefined,
        currentWorkflow: workflow,
      });

      const assistantContent = r.text || "I'm not sure how to help with that. Try describing what you want your Shortcut to do.";
      setMessages((prev) => [...prev, { role: 'assistant', content: assistantContent, ts: new Date().toISOString() }]);

      if (r.actions && r.actions.length > 0) {
        const newActions = r.actions.map((a: any) => createActionFromDef({
          id: a.type,
          name: a.name || a.type,
          category: 'ai',
          icon: 'Sparkles',
          color: '167 139 250',
          description: a.description || '',
          inputs: a.inputs || {},
          outputs: a.outputs || {},
          defaults: a.config || {},
          compatibility: 'api',
        }));
        onGenerate(newActions);
      }
    } catch (e: any) {
      setMessages((prev) => [...prev, { role: 'assistant', content: e.message || 'Failed to generate. Please try again.', ts: new Date().toISOString() }]);
    } finally {
      setBusy(false);
    }
  }, [input, busy, providerId, modelValue, workflow, onGenerate]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="flex flex-col h-full border-r border-line/70 bg-panel">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="rounded-full bg-accent/10 p-1.5">
            <Sparkles size={14} className="text-accent" />
          </div>
          <div>
            <div className="text-sm font-semibold text-ink">AI Assistant</div>
            <div className="text-[10px] text-mute">Describe your Shortcut</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <select className="field !w-auto !py-1.5 text-xs" value={providerId} onChange={(e) => { setProviderId(e.target.value); setSelectedModel(''); setCustomModel(''); }} aria-label="AI provider">
            <option value="">Default provider</option>
            {PROVIDER_OPTIONS.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          {providerId && (
            <div className="flex items-center gap-2 min-w-[150px]">
              {fetchingModels ? <Spinner className="w-3 h-3" /> : null}
              <select className="field !w-auto !py-1.5 text-xs flex-1" value={modelValue} onChange={(e) => { setSelectedModel(e.target.value); setCustomModel(''); }} aria-label="AI model">
                <option value="">Default model</option>
                {fetchedModels.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
              <label className="flex items-end gap-1 pb-0.5 text-[10px]">
                <input type="checkbox" checked={!!customModel} onChange={(e) => { if (!e.target.checked) setCustomModel(''); }} />
                Custom
              </label>
              {customModel ? (
                <input className="field !w-auto !py-1.5 text-xs w-[110px]" value={customModel} onChange={(e) => { setSelectedModel(''); setCustomModel(e.target.value); }} placeholder="model name" />
              ) : null}
            </div>
          )}
          {providerId ? (
            <Badge tone={PROVIDER_CATALOG.find((p) => p.id === providerId)?.kind === 'ollama' ? 'info' : 'accent'}>{activeModelLabel}</Badge>
          ) : (
            <Badge tone="mute">Offline engine</Badge>
          )}
          {busy && <span className="flex items-center gap-1"><Spinner className="w-3 h-3" /> <span className="text-[10px] text-mute">Generating…</span></span>}
        </div>
      </div>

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
          <div key={i} className={cx('flex gap-3 max-w-[90%]', m.role === 'user' ? 'flex-row-reverse' : '')}>
            <div className="shrink-0">
              {m.role === 'user' ? <User size={16} className="text-mute" /> : <Bot size={16} className="text-accent" />}
            </div>
            <div className={cx(
              'rounded-lg px-3 py-2 text-sm leading-relaxed break-words',
              m.role === 'user' ? 'bg-accent text-accent-ink rounded-tr-none' : 'bg-raised text-ink rounded-tl-none'
            )}>{m.content}</div>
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
            className="flex-1 field resize-none min-h-[44px] max-h-[120px] text-sm"
            placeholder="Describe your shortcut…"
            rows={1}
          />
          <button className="btn btn-sm" disabled={busy || !input.trim()} onClick={send}>
            <Send size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

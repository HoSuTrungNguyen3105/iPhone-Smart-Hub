import type { ProviderDoc } from '../types';

export type ProviderKind = 'openai-compat' | 'anthropic' | 'gemini' | 'ollama';

export interface ProviderCatalogEntry {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  suggestions: string[];
  /** Some hosts need an extra header for browser (CORS) calls. */
  browserNote?: string;
}

/**
 * Client-only build: the browser talks to the provider directly.
 * Phase 2: API keys are NOT entered in the UI and are NOT stored in
 * localStorage. Each key is read at build/dev-start time from the project's
 * .env file (see .env.example) via import.meta.env, e.g. VITE_OPENAI_API_KEY.
 * Note: Vite embeds VITE_* values in the built bundle, so only use keys you
 * are comfortable shipping to your own browser (personal/local use).
 * A custom OpenAI-compatible proxy can be used when a vendor blocks CORS.
 */

/** Provider id -> .env variable that carries its API key. */
export const PROVIDER_ENV_VARS: Record<string, string> = {
  openai: 'VITE_OPENAI_API_KEY',
  anthropic: 'VITE_ANTHROPIC_API_KEY',
  gemini: 'VITE_GEMINI_API_KEY',
  deepseek: 'VITE_DEEPSEEK_API_KEY',
  groq: 'VITE_GROQ_API_KEY',
  ollama: 'VITE_OLLAMA_API_KEY',
  custom: 'VITE_CUSTOM_API_KEY',
};

export function envVarName(providerId: string): string {
  return PROVIDER_ENV_VARS[providerId] || '';
}

/** The provider's API key from .env (import.meta.env), or '' when not set. */
export function envApiKey(providerId: string): string {
  const name = envVarName(providerId);
  if (!name) return '';
  const v = import.meta.env[name] as string | undefined;
  return typeof v === 'string' ? v.trim() : '';
}
export const PROVIDER_CATALOG: ProviderCatalogEntry[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai-compat',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    suggestions: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1'],
    browserNote: 'OpenAI allows browser requests, but your key is exposed to this page. Use a restricted key.',
  },
  {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5',
    suggestions: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-1'],
    browserNote: 'Anthropic requires the browser-access header; this app adds it automatically.',
  },
  {
    id: 'gemini',
    name: 'Gemini (Google)',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-2.0-flash',
    suggestions: ['gemini-2.0-flash', 'gemini-1.5-pro', 'gemini-1.5-flash'],
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    kind: 'openai-compat',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    suggestions: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'groq',
    name: 'Groq',
    kind: 'openai-compat',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b',
    suggestions: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
  },
  {
    id: 'ollama',
    name: 'Ollama (local)',
    kind: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.1',
    suggestions: ['llama3.1', 'llama3.2', 'llama3.2:3b', 'llama3.2:1b', 'qwen2.5', 'mistral', 'gemma2'],
    browserNote: 'Ollama runs locally on your machine. Make sure the Ollama app is running and the model is pulled.',
  },
  {
    id: 'custom',
    name: 'Custom API (OpenAI-compatible)',
    kind: 'openai-compat',
    baseUrl: '',
    model: '',
    suggestions: [],
    browserNote: 'Point this at your own CORS-enabled proxy or an OpenAI-compatible gateway.',
  },
];

export function defaultProviderDoc(p: ProviderCatalogEntry, at = new Date().toISOString()): ProviderDoc {
  return {
    id: p.id,
    name: p.name,
    enabled: false,
    model: p.model,
    baseUrl: p.baseUrl,
    status: 'untested',
    lastTestedAt: null,
    lastError: '',
    createdAt: at,
    updatedAt: at,
  };
}

export interface ProviderRuntime {
  id: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  model: string;
  apiKey: string;
}

export function runtimeFromDoc(entry: ProviderCatalogEntry, doc: ProviderDoc | undefined): ProviderRuntime {
  return {
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    baseUrl: (doc?.baseUrl || entry.baseUrl || '').replace(/\/+$/, ''),
    model: doc?.model || entry.model,
    // Keys come only from .env. Any apiKey left in an old stored doc is ignored.
    apiKey: envApiKey(entry.id),
  };
}

export function isRuntimeUsable(rt: ProviderRuntime): boolean {
  if (rt.kind === 'ollama') return !!(rt.baseUrl && rt.model);
  return !!(rt.apiKey && rt.baseUrl && rt.model);
}

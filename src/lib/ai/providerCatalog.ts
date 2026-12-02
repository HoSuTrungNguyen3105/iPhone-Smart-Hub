import type { ProviderDoc } from '../types';

export type ProviderKind = 'openai-compat' | 'anthropic' | 'gemini';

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
 * Client-only build: the browser talks to the provider directly, so the key
 * lives in this browser's localStorage. Nothing is sent anywhere else.
 * A custom OpenAI-compatible proxy can be used when a vendor blocks CORS.
 */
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
    model: 'llama-3.3-70b-versatile',
    suggestions: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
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
    apiKey: '',
    keyLast4: '',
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
    apiKey: doc?.apiKey || '',
  };
}

export function isRuntimeUsable(rt: ProviderRuntime): boolean {
  return !!(rt.apiKey && rt.baseUrl && rt.model);
}

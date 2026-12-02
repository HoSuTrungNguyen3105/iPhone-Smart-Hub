import { db } from '../db';
import type { AiCompleteResult } from '../types';
import { PROVIDER_CATALOG, envVarName, isRuntimeUsable, runtimeFromDoc, type ProviderRuntime } from './providerCatalog';

export interface CompleteOptions {
  system?: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  json?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}

function trim(s: unknown, n = 320) {
  const t = String(s ?? '');
  return t.length > n ? t.slice(0, n) + '…' : t;
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
      // Never send cookies to provider domains.
      credentials: 'omit',
      mode: 'cors',
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not json */
    }
    if (!res.ok) {
      const msg = json?.error?.message || json?.error || json?.message || text;
      throw new Error(`Provider HTTP ${res.status}: ${trim(typeof msg === 'string' ? msg : JSON.stringify(msg))}`);
    }
    if (!json) throw new Error('Provider returned a non-JSON response (it may be a CORS/HTML error page).');
    return json;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error(`Provider timed out after ${Math.round(timeoutMs / 1000)}s`);
    if (e?.name === 'TypeError' && /fetch/i.test(String(e?.message))) {
      throw new Error('Network/CORS error. The provider may block browser calls; use the Custom API provider with your own CORS-enabled proxy.');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Direct browser call. The API key never leaves this device except to the provider. */
export async function complete(rt: ProviderRuntime, opts: CompleteOptions): Promise<string> {
  if (!rt.apiKey && rt.kind !== 'ollama') throw new Error(`No API key configured for this provider. Set ${envVarName(rt.id) || 'its VITE_*_API_KEY variable'} in the project's .env file, then restart dev / rebuild.`);
  if (!rt.baseUrl) throw new Error('No base URL configured for this provider');
  if (!rt.model) throw new Error('No model configured for this provider');

  const { system = '', messages, json = false, maxTokens = 2048, timeoutMs = 60000 } = opts;

  if (rt.kind === 'anthropic') {
    const data = await postJson(
      `${rt.baseUrl}/v1/messages`,
      {
        'x-api-key': rt.apiKey,
        'anthropic-version': '2023-06-01',
        // Required for calls made directly from a browser.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      { model: rt.model, max_tokens: maxTokens, system: system || undefined, messages },
      timeoutMs,
    );
    return (data.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
  }

  if (rt.kind === 'gemini') {
    const data = await postJson(
      `${rt.baseUrl}/v1beta/models/${encodeURIComponent(rt.model)}:generateContent`,
      { 'x-goog-api-key': rt.apiKey },
      {
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) },
      },
      timeoutMs,
    );
    return (data.candidates?.[0]?.content?.parts || []).map((p: any) => p.text || '').join('');
  }

  const body: any = {
    model: rt.model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages],
    max_tokens: maxTokens,
  };
  const headers = { authorization: `Bearer ${rt.apiKey}` };
  let data;
  try {
    data = await postJson(`${rt.baseUrl}/chat/completions`, headers, json ? { ...body, response_format: { type: 'json_object' } } : body, timeoutMs);
  } catch (e: any) {
    if (json && /HTTP 400/.test(String(e?.message))) {
      data = await postJson(`${rt.baseUrl}/chat/completions`, headers, body, timeoutMs);
    } else throw e;
  }
  return data.choices?.[0]?.message?.content ?? '';
}

export function providerViews() {
  const data = db.data;
  return PROVIDER_CATALOG.map((entry) => {
    const doc = data.providers[entry.id];
    const rt = runtimeFromDoc(entry, doc);
    return {
      id: entry.id,
      name: entry.name,
      kind: entry.kind,
      enabled: !!doc?.enabled || !!rt.apiKey,
      model: rt.model,
      baseUrl: rt.baseUrl,
      suggestions: entry.suggestions,
      browserNote: entry.browserNote || '',
      hasKey: !!rt.apiKey,
      keySource: (rt.apiKey ? 'env' : 'none') as 'env' | 'none',
      envVar: envVarName(entry.id),
      status: doc?.status || 'untested',
      lastTestedAt: doc?.lastTestedAt || null,
      lastError: doc?.lastError || '',
      isDefault: data.settings.defaultProvider === entry.id,
    };
  });
}

export function pickRuntime(requestedId?: string): ProviderRuntime | null {
  const data = db.data;
  const order = [requestedId, data.settings.defaultProvider, ...PROVIDER_CATALOG.map((p) => p.id)].filter(Boolean) as string[];

  // If a specific provider was requested, try it first and throw if not usable.
  if (requestedId) {
    const entry = PROVIDER_CATALOG.find((p) => p.id === requestedId);
    if (entry) {
      const doc = data.providers[requestedId];
      const rt = runtimeFromDoc(entry, doc);
      const usable = rt.kind === 'ollama' ? !!(rt.baseUrl && rt.model) : !!(rt.apiKey && rt.baseUrl && rt.model);
      if (usable) return rt;
      throw new Error(`Provider "${entry.name}" is not fully configured (key, base URL and model are required).`);
    }
  }

  // Fall back to default provider or catalog order (skipping the already-tried requestedId).
  for (const id of order) {
    if (id === requestedId) continue;
    const entry = PROVIDER_CATALOG.find((p) => p.id === id);
    if (!entry) continue;
    const doc = data.providers[id];
    const rt = runtimeFromDoc(entry, doc);
    if (rt.kind !== 'ollama' && !doc?.enabled && !rt.apiKey) continue;
    if (isRuntimeUsable(rt)) return rt;
  }
  return null;
}

export async function aiComplete(
  prompt: string,
  { system = '', providerId, maxTokens = 1200, json = false }: { system?: string; providerId?: string; maxTokens?: number; json?: boolean } = {},
): Promise<AiCompleteResult> {
  const rt = pickRuntime(providerId);
  if (!rt) throw new Error('No AI provider is connected. Set a provider key in the project .env file (see AI Integrations / .env.example), restart dev or rebuild, or use the offline tools on this page.');
  try {
    const text = await complete(rt, { system, messages: [{ role: 'user', content: prompt }], maxTokens, json });
    db.trackUsage(rt.id, 'ai-complete', true);
    return { text, provider: rt.id, model: rt.model, usedAI: true };
  } catch (e) {
    db.trackUsage(rt.id, 'ai-complete', false);
    throw e;
  }
}

/* ------------------------------------------------------------------ */
/* Fetch available models from the provider API                       */
/* ------------------------------------------------------------------ */
export interface ProviderModel {
  id: string;
  name: string;
}

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs: number): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal, credentials: 'omit', mode: 'cors' });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    if (!res.ok) {
      const msg = json?.error?.message || json?.error || json?.message || text;
      throw new Error(`Provider HTTP ${res.status}: ${String(msg).slice(0, 200)}`);
    }
    return json;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error(`Provider timed out after ${Math.round(timeoutMs / 1000)}s`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Call the provider's models endpoint and return a list of {id, name}. */
export async function fetchProviderModels(rt: ProviderRuntime): Promise<ProviderModel[]> {
  const headers: Record<string, string> = {};
  if (rt.apiKey && rt.kind !== 'gemini' && rt.kind !== 'ollama') headers['authorization'] = `Bearer ${rt.apiKey}`;
  if (rt.kind === 'anthropic') {
    headers['x-api-key'] = rt.apiKey;
    headers['anthropic-version'] = '2023-06-01';
  }
  if (rt.kind === 'gemini') headers['x-goog-api-key'] = rt.apiKey;

  let data: any;
  let ids: string[] = [];

  if (rt.kind === 'ollama') {
    data = await fetchJson(`${rt.baseUrl.replace(/\/+$/, '')}/api/tags`, headers, 30000);
    ids = (data?.models || []).map((m: any) => m.name || m.id).filter(Boolean);
  } else if (rt.kind === 'gemini') {
    data = await fetchJson(`https://generativelanguage.googleapis.com/v1beta/models?key=${rt.apiKey}`, headers, 30000);
    ids = (data?.models || []).map((m: any) => m.name?.replace(/^models\//, '') || m.id).filter(Boolean);
  } else if (rt.kind === 'anthropic') {
    data = await fetchJson('https://api.anthropic.com/v1/models', headers, 30000);
    ids = (data?.data || []).map((m: any) => m.id).filter(Boolean);
  } else {
    // openai-compat: openai, groq, deepseek, custom
    data = await fetchJson(`${rt.baseUrl.replace(/\/+$/, '')}/models`, headers, 30000);
    ids = (data?.data || []).map((m: any) => m.id).filter(Boolean);
  }

  return ids.map((id: string) => ({ id, name: id }));
}


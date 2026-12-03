import { decryptSecret } from '../crypto.js';

/** Provider catalog. `kind` decides the wire protocol. Models are only suggestions. */
export const PROVIDER_CATALOG = [
  {
    id: 'openai',
    name: 'OpenAI',
    kind: 'openai-compat',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    suggestions: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini'],
    envKey: 'OPENAI_API_KEY',
  },
  {
    id: 'anthropic',
    name: 'Claude (Anthropic)',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-5-5',
    suggestions: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
    envKey: 'ANTHROPIC_API_KEY',
  },
  {
    id: 'gemini',
    name: 'Gemini (Google)',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-2.0-flash',
    suggestions: ['gemini-2.0-flash', 'gemini-1.5-pro'],
    envKey: 'GEMINI_API_KEY',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    kind: 'openai-compat',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    suggestions: ['deepseek-chat', 'deepseek-reasoner'],
    envKey: 'DEEPSEEK_API_KEY',
  },
  {
    id: 'groq',
    name: 'Groq',
    kind: 'openai-compat',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b',
    suggestions: ['openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'],
    envKey: 'GROQ_API_KEY',
  },
  {
    id: 'ollama',
    name: 'Ollama (local)',
    kind: 'ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.1',
    suggestions: ['llama3.1', 'llama3.2', 'llama3.2:3b', 'llama3.2:1b', 'qwen2.5', 'mistral', 'gemma2'],
    envKey: 'OLLAMA_API_KEY',
  },
  {
    id: 'custom',
    name: 'Custom API (OpenAI-compatible)',
    kind: 'openai-compat',
    baseUrl: '',
    model: '',
    suggestions: [],
    envKey: 'CUSTOM_API_KEY',
  },
];

export function defaultProviderDoc(p) {
  return {
    id: p.id,
    name: p.name,
    enabled: false,
    model: p.model,
    baseUrl: p.baseUrl,
    apiKeyEnc: '',
    keyLast4: '',
    status: 'untested', // untested | connected | error
    lastTestedAt: null,
    lastError: '',
  };
}

/** Merge the DB doc with the catalog + environment key. Returns the usable runtime config or null. */
export function resolveRuntime(catalogEntry, doc) {
  const envKey = process.env[catalogEntry.envKey] || '';
  let apiKey = envKey;
  let keySource = envKey ? 'env' : 'none';
  if (!apiKey && doc?.apiKeyEnc) {
    try {
      apiKey = decryptSecret(doc.apiKeyEnc);
      keySource = 'stored';
    } catch {
      apiKey = '';
    }
  }
  return {
    id: catalogEntry.id,
    name: catalogEntry.name,
    kind: catalogEntry.kind,
    baseUrl: (doc?.baseUrl || catalogEntry.baseUrl || '').replace(/\/+$/, ''),
    model: doc?.model || catalogEntry.model,
    apiKey,
    keySource,
  };
}

function trim(s, n = 300) {
  s = String(s ?? '');
  return s.length > n ? s.slice(0, n) + '…' : s;
}

async function post(url, headers, body, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not json */
    }
    if (!res.ok) {
      const msg = json?.error?.message || json?.error || json?.message || text;
      const err = new Error(`Provider HTTP ${res.status}: ${trim(typeof msg === 'string' ? msg : JSON.stringify(msg))}`);
      err.status = res.status;
      throw err;
    }
    if (!json) throw new Error('Provider returned a non-JSON response');
    return json;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Provider timed out after ${Math.round(timeoutMs / 1000)}s`);
    if (e.cause?.code) throw new Error(`Network error: ${e.cause.code}`);
    throw e;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Unified completion call.
 * @param rt runtime config from resolveRuntime()
 * @param opts { system?: string, messages: {role:'user'|'assistant', content:string}[], json?: boolean, maxTokens?: number }
 * @returns {Promise<string>} assistant text
 */
export async function complete(rt, { system = '', messages, json = false, maxTokens = 2048, timeoutMs = 60000 }) {
  if (rt.kind !== 'ollama' && !rt.apiKey) throw new Error('No API key configured for this provider');
  if (!rt.baseUrl) throw new Error('No base URL configured for this provider');
  if (!rt.model) throw new Error('No model configured for this provider');

  if (rt.kind === 'ollama') {
    const data = await post(`${rt.baseUrl.replace(/\/+$/, '')}/api/chat`, {},
      { model: rt.model, messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages], stream: false, options: { num_predict: maxTokens } }, timeoutMs);
    return data.message?.content ?? '';
  }

  if (rt.kind === 'anthropic') {
    const data = await post(
      `${rt.baseUrl}/v1/messages`,
      { 'x-api-key': rt.apiKey, 'anthropic-version': '2023-06-01' },
      { model: rt.model, max_tokens: maxTokens, system: system || undefined, messages },
      timeoutMs,
    );
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  }

  if (rt.kind === 'gemini') {
    const data = await post(
      `${rt.baseUrl}/v1beta/models/${encodeURIComponent(rt.model)}:generateContent`,
      { 'x-goog-api-key': rt.apiKey },
      {
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents: messages.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: { maxOutputTokens: maxTokens, ...(json ? { responseMimeType: 'application/json' } : {}) },
      },
      timeoutMs,
    );
    return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
  }

  // OpenAI-compatible (OpenAI, DeepSeek, Groq, Custom)
  const body = {
    model: rt.model,
    messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages],
    max_tokens: maxTokens,
  };
  const headers = { authorization: `Bearer ${rt.apiKey}` };
  let data;
  try {
    data = await post(`${rt.baseUrl}/chat/completions`, headers, json ? { ...body, response_format: { type: 'json_object' } } : body, timeoutMs);
  } catch (e) {
    // Some compatible servers reject response_format; retry once without it.
    if (json && e.status === 400) data = await post(`${rt.baseUrl}/chat/completions`, headers, body, timeoutMs);
    else throw e;
  }
  return data.choices?.[0]?.message?.content ?? '';
}

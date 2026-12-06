// Thin HTTP clients: Supabase (PostgREST), the chat model (OpenAI-compatible),
// Ollama web search/fetch, and Mimi's gateway. All use global fetch.

export class HttpError extends Error {
  constructor(service, status, body) {
    super(`${service} returned HTTP ${status}: ${String(body).slice(0, 300)}`);
    this.service = service;
    this.status = status;
    this.body = body;
  }
}

async function request(service, url, { method = 'GET', headers = {}, body, timeoutMs = 30_000, fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url, {
    method,
    headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new HttpError(service, res.status, text);
  if (!text) return null;
  try { return JSON.parse(text); } catch { return text; }
}

// ---------- Supabase ----------
export function supabase({ url, key, fetchImpl }) {
  const headers = { apikey: key };
  // New sb_secret_ keys go only in `apikey`; legacy JWT keys also need Authorization.
  if (!key.startsWith('sb_')) headers.authorization = `Bearer ${key}`;
  const call = (path, opts = {}) => {
    const qs = opts.query ? `?${new URLSearchParams(opts.query)}` : '';
    return request('Supabase', `${url}/rest/v1/${path}${qs}`, {
      method: opts.method,
      body: opts.body,
      fetchImpl,
      headers: { ...headers, ...(opts.prefer ? { prefer: opts.prefer } : {}) },
    });
  };
  return {
    select: (table, query = {}) => call(table, { query: { select: '*', ...query } }),
    insert: (table, rows, { ignoreDuplicates = false } = {}) =>
      call(table, {
        method: 'POST',
        body: rows,
        prefer: ['return=representation', ignoreDuplicates ? 'resolution=ignore-duplicates' : ''].filter(Boolean).join(','),
      }),
    upsert: (table, rows, onConflict) =>
      call(table, { method: 'POST', body: rows, query: onConflict ? { on_conflict: onConflict } : {}, prefer: 'return=representation,resolution=merge-duplicates' }),
    update: (table, query, patch) => call(table, { method: 'PATCH', query, body: patch, prefer: 'return=representation' }),
    rpc: (fn, args = {}) => call(`rpc/${fn}`, { method: 'POST', body: args }),
  };
}

export const isDuplicate = (err) => err instanceof HttpError && (err.status === 409 || /23505/.test(err.body));

// ---------- Chat model ----------
// Any OpenAI-compatible /chat/completions endpoint: local Ollama by default.
export function chatModel({ baseUrl, model, apiKey, timeoutMs = 180_000, fetchImpl }) {
  let calls = 0;
  async function complete(messages, { json = false, temperature = 0.3, maxTokens = 1200 } = {}) {
    calls += 1;
    const data = await request('AI model', `${baseUrl}/chat/completions`, {
      method: 'POST',
      timeoutMs,
      fetchImpl,
      headers: { authorization: `Bearer ${apiKey}` },
      body: {
        model,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: false,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      },
    });
    const text = data?.choices?.[0]?.message?.content ?? '';
    return stripThinking(String(text));
  }
  return {
    model,
    get calls() { return calls; },
    complete,
    // Ask for JSON and validate it. Small local models sometimes wrap JSON in prose,
    // so we pull out the first {...} block and retry once with the error.
    async json(system, user, validate, opts = {}) {
      const messages = [
        { role: 'system', content: `${system}\nReply with one JSON object only. No prose, no code fences.` },
        { role: 'user', content: user },
      ];
      let lastError;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const text = await complete(messages, { ...opts, json: true });
        try {
          const value = parseJsonObject(text);
          const problem = validate ? validate(value) : null;
          if (!problem) return value;
          lastError = new Error(`AI reply failed validation: ${problem}`);
        } catch (err) {
          lastError = err;
        }
        messages.push({ role: 'assistant', content: text }, { role: 'user', content: `That was not valid: ${lastError.message}. Reply again with the corrected JSON object only.` });
      }
      throw lastError;
    },
  };
}

export function stripThinking(text) {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

export function parseJsonObject(text) {
  const clean = String(text).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(clean); } catch {}
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start >= 0 && end > start) return JSON.parse(clean.slice(start, end + 1));
  throw new Error('AI reply contained no JSON object');
}

// ---------- Ollama web search / fetch (https://docs.ollama.com/capabilities/web-search) ----------
export function webTools({ apiKey, fetchImpl }) {
  const headers = { authorization: `Bearer ${apiKey}` };
  return {
    enabled: Boolean(apiKey),
    async search(query, maxResults = 5) {
      const data = await request('Ollama web search', 'https://ollama.com/api/web_search', {
        method: 'POST', headers, fetchImpl, body: { query, max_results: Math.min(10, maxResults) },
      });
      return Array.isArray(data?.results) ? data.results : [];
    },
    async fetchPage(url) {
      const data = await request('Ollama web fetch', 'https://ollama.com/api/web_fetch', {
        method: 'POST', headers, fetchImpl, body: { url }, timeoutMs: 45_000,
      });
      return { title: data?.title ?? '', content: String(data?.content ?? ''), links: Array.isArray(data?.links) ? data.links : [] };
    },
  };
}

// ---------- Mimi gateway (mimi-social/gateway, admin port) ----------
export function mimiGateway({ baseUrl, key, fetchImpl }) {
  const headers = { 'x-mimi-key': key };
  return {
    enabled: Boolean(key),
    posts: async (status) => (await request('Mimi', `${baseUrl}/api/posts${status ? `?status=${encodeURIComponent(status)}` : ''}`, { headers, fetchImpl }))?.posts ?? [],
    handoffs: async () => (await request('Mimi', `${baseUrl}/api/dm/handoffs`, { headers, fetchImpl }))?.handoffs ?? [],
  };
}

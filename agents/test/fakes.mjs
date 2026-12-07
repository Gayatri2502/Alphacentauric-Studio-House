// In-memory stand-ins for Supabase, the AI model, web search and Mimi, used by tests.
import crypto from 'node:crypto';
import { HttpError } from '../src/clients.mjs';

const UNIQUE = {
  prospects: ['domain'], approvals: ['dedupe_key'], agent_tasks: ['dedupe_key'],
  lead_scores: ['enquiry_id'], prospect_pages: ['prospect_id', 'url'], agent_memory: ['agent', 'key'], agent_reports: ['agent', 'period', 'period_start'],
  suppression_list: ['value'],
};
const DEFAULTS = {
  approvals: () => ({ status: 'pending' }), prospects: () => ({ status: 'new' }),
  agent_tasks: () => ({ status: 'queued', attempts: 0, run_after: new Date().toISOString() }),
};

function matches(row, query) {
  for (const [k, raw] of Object.entries(query)) {
    if (['select', 'order', 'limit', 'on_conflict'].includes(k)) continue;
    const v = row[k];
    const [op, ...rest] = String(raw).split('.');
    const arg = rest.join('.');
    if (op === 'eq' && String(v) !== arg) return false;
    if (op === 'gte' && !(v >= arg || Number(v) >= Number(arg))) return false;
    if (op === 'lt' && !(v < arg)) return false;
    if (op === 'in' && !arg.slice(1, -1).split(',').includes(String(v))) return false;
    if (op === 'not' && arg === 'is.null' && (v === null || v === undefined)) return false;
  }
  return true;
}

export function fakeDb(seed = {}) {
  const tables = {};
  for (const [t, rows] of Object.entries(seed)) tables[t] = rows.map((r) => ({ ...r }));
  const T = (t) => (tables[t] ??= []);
  let seq = 1;
  const keyOf = (t, r) => (UNIQUE[t] ? UNIQUE[t].map((k) => r[k]).join('|') : null);
  function put(t, row, mode) {
    const k = keyOf(t, row);
    const hasKey = UNIQUE[t] && UNIQUE[t].every((f) => row[f] !== undefined && row[f] !== null);
    const existing = hasKey ? T(t).find((r) => keyOf(t, r) === k) : null;
    if (existing) {
      if (mode === 'merge') return Object.assign(existing, row);
      if (mode === 'ignore') return null;
      throw new HttpError('Supabase', 409, '{"code":"23505"}');
    }
    const full = { id: row.id ?? (t === 'agent_events' || t === 'agent_runs' ? seq++ : crypto.randomUUID()), created_at: new Date().toISOString(), ...(DEFAULTS[t]?.() ?? {}), ...row };
    T(t).push(full);
    return full;
  }
  const db = {
    tables,
    async select(t, query = {}) {
      let rows = T(t).filter((r) => matches(r, query));
      if (query.order) { const [f, dir] = query.order.split('.'); rows = rows.sort((a, b) => (a[f] > b[f] ? 1 : -1) * (dir === 'desc' ? -1 : 1)); }
      if (query.limit) rows = rows.slice(0, Number(query.limit));
      return rows.map((r) => ({ ...r }));
    },
    async insert(t, rows, { ignoreDuplicates } = {}) { return rows.map((r) => put(t, r, ignoreDuplicates ? 'ignore' : 'error')).filter(Boolean); },
    async upsert(t, rows) { return rows.map((r) => put(t, r, 'merge')); },
    async update(t, query, patch) { const hit = T(t).filter((r) => matches(r, query)); hit.forEach((r) => Object.assign(r, patch)); return hit; },
    async rpc(fn, args) {
      if (fn !== 'claim_agent_task') throw new Error(`no rpc ${fn}`);
      const task = T('agent_tasks').find((r) => r.to_agent === args.p_agent && r.status === 'queued' && r.run_after <= new Date().toISOString() && r.attempts < 5);
      if (!task) return [];
      Object.assign(task, { status: 'running', attempts: task.attempts + 1, locked_at: new Date().toISOString() });
      return [{ ...task }];
    },
  };
  return db;
}

// Fake model: `replies` maps a substring of the system prompt to a function returning the reply object.
export function fakeLlm(replies) {
  let calls = 0;
  const pick = (system) => {
    for (const [needle, fn] of Object.entries(replies)) if (system.includes(needle)) return fn;
    throw new Error(`fake LLM has no reply for: ${system.slice(0, 60)}`);
  };
  return {
    model: 'fake',
    get calls() { return calls; },
    async complete(messages) { calls += 1; const r = pick(messages[0].content)(messages); return typeof r === 'string' ? r : JSON.stringify(r); },
    async json(system, user, validate) {
      calls += 1;
      const v = pick(system)([{ content: system }, { content: user }]);
      const problem = validate?.(v);
      if (problem) throw new Error(`AI reply failed validation: ${problem}`);
      return v;
    },
  };
}

export function fakeWeb(pages, results) {
  return {
    enabled: true,
    async search() { return results; },
    async fetchPage(url) {
      const p = pages[url] ?? pages[url.replace(/\/$/, '')];
      if (!p) throw new Error(`404 ${url}`);
      return { title: p.title ?? '', content: p.content ?? '', links: p.links ?? [] };
    },
  };
}

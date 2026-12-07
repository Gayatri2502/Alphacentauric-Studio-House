// Agent HQ rules and Supabase client, kept free of Firebase imports so they can be unit-tested.
const EMAIL_KINDS = new Set(['outreach_email', 'enquiry_reply', 'follow_up', 'client_update', 'invoice_reminder']);
const FUNCTION_KINDS = { quotation: 'sendQuotation', meeting: 'bookClientMeeting', onboarding: 'sendOnboardingBrief' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/;

// Minimal PostgREST client (same calls the agents make).
function supabase({ url, key, fetchImpl = fetch }) {
  const base = `${String(url).replace(/\/+$/, '')}/rest/v1`;
  const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };
  async function call(method, path, body, prefer) {
    const res = await fetchImpl(`${base}/${path}`, {
      method, headers: { ...headers, ...(prefer ? { prefer } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Supabase ${method} ${path.split('?')[0]} failed (HTTP ${res.status})`);
    return text ? JSON.parse(text) : null;
  }
  return {
    select: (table, qs) => call('GET', `${table}?${qs}`),
    insert: (table, rows) => call('POST', table, rows, 'return=representation'),
    // Conditional update: only rows matching `filter` change. Returns the changed rows.
    update: (table, filter, patch) => call('PATCH', `${table}?${filter}`, patch, 'return=representation'),
  };
}

// Pure decision rules, unit-tested without Firebase.
function planDecision(approval, decision) {
  if (!approval) return { error: ['not-found', 'That approval no longer exists.'] };
  if (decision === 'reject') {
    if (!['pending', 'changes_requested', 'failed'].includes(approval.status)) return { error: ['failed-precondition', `It is already ${approval.status}.`] };
    return { status: 'rejected', from: approval.status };
  }
  if (decision === 'changes') {
    if (approval.status !== 'pending') return { error: ['failed-precondition', `It is already ${approval.status}.`] };
    return { status: 'changes_requested', from: 'pending' };
  }
  if (decision === 'approve') {
    if (!['pending', 'failed'].includes(approval.status)) return { error: ['failed-precondition', `It is already ${approval.status}.`] };
    if (EMAIL_KINDS.has(approval.kind)) return { status: 'approved', from: approval.status, send: 'email' };
    if (FUNCTION_KINDS[approval.kind]) return { status: 'approved', from: approval.status, runFunction: FUNCTION_KINDS[approval.kind] };
    return { status: 'approved', from: approval.status };
  }
  return { error: ['invalid-argument', 'Unknown decision.'] };
}

function isSuppressedBy(values, email) {
  const e = String(email ?? '').toLowerCase();
  const domain = e.split('@')[1] ?? '';
  return values.some((v) => v === e || v === domain);
}

module.exports = { EMAIL_KINDS, FUNCTION_KINDS, UUID, EMAIL, supabase, planDecision, isSuppressedBy };

// Read-only access to the Freelance tracker's Firestore data, for the Operations agent.
// Uses a Google service account (give it only the "Cloud Datastore Viewer" role so it can't write).
import fs from 'node:fs';
import crypto from 'node:crypto';
import { effectiveStatus, invoiceBalance, invoiceTotal } from '../../src/lib/utils.js';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export async function googleAccessToken(sa, { fetchImpl = fetch, now = Date.now() } = {}) {
  const iat = Math.floor(now / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600,
  }));
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${header}.${claims}`), sa.private_key);
  const res = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${b64url(signature)}`,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error(`Google sign-in for the tracker failed (HTTP ${res.status})`);
  return data.access_token;
}

export function trackerReader({ serviceAccountFile, uid, fetchImpl = fetch }) {
  const enabled = Boolean(serviceAccountFile && uid);
  async function load() {
    const sa = JSON.parse(fs.readFileSync(serviceAccountFile, 'utf8'));
    const token = await googleAccessToken(sa, { fetchImpl });
    const base = `https://firestore.googleapis.com/v1/projects/${sa.project_id}/databases/(default)/documents`;
    const get = async (path) => {
      const res = await fetchImpl(`${base}/${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Firestore returned HTTP ${res.status} for ${path.split('/')[0]}`);
      return res.json();
    };
    const ws = await get(`workspaces/${encodeURIComponent(uid)}`);
    const data = ws?.fields?.data?.stringValue ? JSON.parse(ws.fields.data.stringValue) : null;
    // Client-journey email log: only the document times are used, not the contents.
    const sentTimes = [];
    let pageToken = '';
    for (let page = 0; page < 5; page += 1) {
      const list = await get(`journeyLog/${encodeURIComponent(uid)}/sent?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`).catch(() => null);
      for (const d of list?.documents ?? []) sentTimes.push(d.createTime);
      pageToken = list?.nextPageToken ?? '';
      if (!pageToken) break;
    }
    return { data, sentTimes };
  }
  return { enabled, load };
}

// Pure summary of tracker data, so it can be unit-tested.
export function summarizeTracker(data, sentTimes = [], today = new Date()) {
  if (!data) return null;
  const todayStr = today.toISOString().slice(0, 10);
  const payments = data.payments ?? [];
  const clientName = Object.fromEntries((data.clients ?? []).map((c) => [c.id, c.name ?? c.company ?? 'Client']));
  const invoices = (data.invoices ?? []).map((inv) => ({
    id: inv.id, number: inv.number, client: clientName[inv.clientId] ?? 'Client', currency: inv.currency ?? 'USD',
    dueDate: inv.dueDate, total: invoiceTotal(inv), balance: invoiceBalance(inv, payments),
    status: effectiveStatus(inv, payments),
  }));
  const overdue = invoices.filter((i) => i.status === 'overdue').map((i) => ({
    ...i, daysOverdue: Math.max(0, Math.round((Date.parse(todayStr) - Date.parse(i.dueDate)) / 86400_000)),
  }));
  const receivable = {};
  for (const i of invoices) if (['sent', 'partial', 'overdue'].includes(i.status)) receivable[i.currency] = (receivable[i.currency] ?? 0) + i.balance;
  const projects = {};
  for (const p of data.projects ?? []) projects[p.status ?? 'Unknown'] = (projects[p.status ?? 'Unknown'] ?? 0) + 1;
  const leads = {};
  for (const l of data.leads ?? []) { const s = l.stage ?? l.status ?? 'unknown'; leads[s] = (leads[s] ?? 0) + 1; }
  const weekAgo = today.getTime() - 7 * 86400_000;
  return {
    overdue,
    receivable,
    projects,
    leads,
    activeProjects: (data.projects ?? []).filter((p) => p.status === 'Active').map((p) => ({ name: p.name, client: clientName[p.clientId] ?? '' })),
    journeyEmails7d: sentTimes.filter((t) => Date.parse(t) >= weekAgo).length,
  };
}

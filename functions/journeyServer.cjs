// Client-journey email automation on the server.
// - sendJourneyEmail: you approve an email in the tracker; it is sent from the connected Gmail.
// - journeyTick: every 15 minutes, sends the automatic emails that are due (reminders, confirmations).
// - ingestEnquiry: the website form (Supabase webhook) creates a lead and sends E1 straight away.
// Every send is recorded once in journeyLog/{uid}/sent, keyed by lead and event, so an
// email is never sent twice even if a request is retried.
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const { Timestamp } = require('firebase-admin/firestore');
const { createHash, timingSafeEqual } = require('node:crypto');

const WEBHOOK_SECRET = defineSecret('JOURNEY_WEBHOOK_SECRET');
const hash = s => createHash('sha256').update(s).digest('hex');
const loadEngine = () => import('./shared/journey.mjs');

const SERVICE_NAMES = { 'ai-agents': 'AI agents', 'saas-web-app': 'a SaaS web app', 'crm-erp-dashboard': 'a CRM, ERP or dashboard', website: 'a website', 'digital-product': 'a digital product', other: 'your project' };
const COUNTRY_TZ = { 'united states': 'America/New_York', usa: 'America/New_York', us: 'America/New_York', 'united kingdom': 'Europe/London', uk: 'Europe/London', ireland: 'Europe/Dublin', germany: 'Europe/Berlin', france: 'Europe/Paris', netherlands: 'Europe/Amsterdam', spain: 'Europe/Madrid', italy: 'Europe/Rome', sweden: 'Europe/Stockholm', switzerland: 'Europe/Zurich', canada: 'America/Toronto', australia: 'Australia/Sydney', 'new zealand': 'Pacific/Auckland', singapore: 'Asia/Singapore', 'united arab emirates': 'Asia/Dubai', uae: 'Asia/Dubai', india: 'Asia/Kolkata' };

// The checks Gmail sending needs, kept in one place for the callable and the scheduler.
function validateOutgoing(subject, body) {
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 250 || /[\r\n]/.test(subject)) throw new HttpsError('invalid-argument', 'The subject is missing or invalid.');
  if (typeof body !== 'string' || !body.trim() || body.length > 20000) throw new HttpsError('invalid-argument', 'The email body is missing or too long.');
  const unfilled = `${subject}\n${body}`.match(/\[[a-z_]+\]/g);
  if (unfilled) throw new HttpsError('failed-precondition', `Fill in ${[...new Set(unfilled)].join(', ')} before sending.`);
}

function makeJourney({ db, ALPHA_UID, client, decrypt, CLIENT_ID, CLIENT_SECRET, ENCRYPTION_KEY, legacyKeys }) {
  const secrets = [CLIENT_ID, CLIENT_SECRET, ENCRYPTION_KEY];
  const sentCol = () => db.collection('journeyLog').doc(ALPHA_UID).collection('sent');

  async function loadWorkspace() {
    const snap = await db.collection('workspaces').doc(ALPHA_UID).get();
    if (!snap.exists) return { data: { leads: [] } };
    return { data: JSON.parse(snap.data().data || '{}') };
  }
  async function loadSent() {
    const snaps = await sentCol().get();
    const out = {};
    snaps.forEach(d => { const r = d.data(); out[`${r.leadId}|${r.key}`] = { at: r.at?.toDate ? r.at.toDate().toISOString() : r.at, status: r.status, eventId: r.eventId }; });
    return out;
  }
  async function connection() {
    const snap = await db.collection('_privateGoogleConnections').doc(ALPHA_UID).get();
    return snap.exists ? snap.data() : null;
  }

  // Sends one journey email at most once. Returns {status, alreadySent}.
  async function deliver({ conn, lead, event, subject, body, by }) {
    validateOutgoing(subject, body);
    const key = `${lead.id}|${event.key}`;
    const ref = sentCol().doc(hash(key));
    const legacy = (legacyKeys[event.eventId] || []).map(k => db.collection('_mailEvents').doc(hash(`${k}:${lead.id}`)));
    const outcome = await db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (snap.exists) return snap.data().status;
      for (const l of legacy) { const s = await tx.get(l); if (s.exists && s.data().status === 'sent') { tx.create(ref, { leadId: lead.id, key: event.key, eventId: event.eventId, status: 'sent', by: 'legacy', subject, at: Timestamp.now() }); return 'legacy'; } }
      tx.create(ref, { leadId: lead.id, key: event.key, eventId: event.eventId, status: 'sending', by, subject, at: Timestamp.now() });
      return 'new';
    });
    if (outcome === 'sent' || outcome === 'legacy') return { status: 'sent', alreadySent: true };
    if (outcome !== 'new') throw new HttpsError('failed-precondition', 'Delivery of this email is unconfirmed. Check Gmail sent mail before doing anything else.');
    try {
      const attachments = [];
      if (event.attachment === 'brief') {
        const { onboardingBriefPdf } = require('./documents.cjs');
        attachments.push({ name: 'Onboarding-Brief.pdf', bytes: await onboardingBriefPdf({ name: lead.name, email: lead.email, phone: lead.phone || '', service: lead.service || '' }) });
      }
      const oauth = client(); oauth.setCredentials({ refresh_token: decrypt(conn.token) });
      const { google } = require('googleapis');
      const raw = require('./mail.cjs').buildMessage({ to: lead.email, subject, body, attachments });
      const result = await google.gmail({ version: 'v1', auth: oauth }).users.messages.send({ userId: 'me', requestBody: { raw } });
      await ref.update({ status: 'sent', at: Timestamp.now(), messageId: result.data.id || null });
      return { status: 'sent', alreadySent: false };
    } catch (err) {
      console.error('Journey delivery unresolved', event.key, err.message);
      await ref.update({ status: 'unknown' }).catch(() => {});
      throw new HttpsError('unknown', 'Delivery could not be confirmed. Check Gmail sent mail before retrying.');
    }
  }

  const sendJourneyEmail = onCall({ region: 'us-central1', secrets }, async request => {
    if (request.auth?.uid !== ALPHA_UID) throw new HttpsError('permission-denied', 'Only the workspace owner can send client emails.');
    const { leadId, key, subject, body } = request.data || {};
    if (typeof leadId !== 'string' || !/^[-\w]{1,100}$/.test(leadId) || typeof key !== 'string' || key.length > 200) throw new HttpsError('invalid-argument', 'Invalid email request.');
    const conn = await connection();
    if (!conn) throw new HttpsError('failed-precondition', 'Connect the Alphacentauric Google account in Settings first.');
    const { computeEvents } = await loadEngine();
    const { data } = await loadWorkspace();
    const lead = (data.leads || []).find(l => l.id === leadId);
    if (!lead) throw new HttpsError('not-found', 'This lead is not saved yet. Wait a moment and try again.');
    const sent = await loadSent();
    const event = computeEvents({ lead, settings: data.journey, sent }).find(e => e.key === key);
    if (!event) throw new HttpsError('failed-precondition', 'This email is not part of the client journey right now. Reload and try again.');
    if (!['due', 'scheduled'].includes(event.status)) throw new HttpsError('failed-precondition', `This email cannot be sent: ${event.reason || event.status}.`);
    return deliver({ conn, lead, event, subject, body, by: 'approved' });
  });

  const journeyTick = onSchedule({ schedule: 'every 15 minutes', region: 'us-central1', secrets, timeoutSeconds: 300 }, async () => {
    const { data } = await loadWorkspace();
    if (!data.journey?.activatedAt) return;
    const conn = await connection();
    if (!conn) { console.warn('Journey tick skipped: Google is not connected'); return; }
    const { autoSendable } = await loadEngine();
    const sent = await loadSent();
    const now = new Date().toISOString();
    let count = 0;
    for (const lead of data.leads || []) {
      for (const event of autoSendable({ lead, settings: data.journey, sent, now })) {
        if (count >= 40) return; // stays far below Gmail's daily limit
        try { await deliver({ conn, lead, event, subject: event.subject, body: event.body, by: 'auto' }); count++; sent[`${lead.id}|${event.key}`] = { at: now, status: 'sent', eventId: event.eventId }; }
        catch (e) { console.error('Journey auto email failed', lead.id, event.key, e.message); }
      }
    }
    console.log(`Journey tick sent ${count} email(s)`);
  });

  const ingestEnquiry = onRequest({ region: 'us-central1', secrets: [...secrets, WEBHOOK_SECRET] }, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const given = Buffer.from(String(req.get('x-journey-secret') || ''));
    const expected = Buffer.from(WEBHOOK_SECRET.value());
    if (req.method !== 'POST' || given.length !== expected.length || !timingSafeEqual(given, expected)) return res.status(401).send('Unauthorized');
    const r = req.body?.record;
    if (req.body?.type !== 'INSERT' || !r || typeof r.id !== 'string' || !/^[-\w]{8,64}$/.test(r.id) || typeof r.email !== 'string' || typeof r.name !== 'string') return res.status(400).send('Unexpected payload');
    const id = `web-${r.id}`;
    const tz = COUNTRY_TZ[String(r.country || '').trim().toLowerCase()] || null;
    const lead = {
      id, name: r.name.slice(0, 100), company: (r.company || '').slice(0, 150), email: r.email.trim().slice(0, 254), phone: '',
      service: SERVICE_NAMES[r.service] || 'your project', notes: [r.message, `Budget: ${r.budget}`, `Timeline: ${r.timeline}`, `Country: ${r.country}`].filter(Boolean).join('\n').slice(0, 4500),
      stage: 'new', createdAt: String(r.created_at || new Date().toISOString()).slice(0, 10), receivedAt: r.created_at || new Date().toISOString(),
      source: 'website', timezone: tz, followUp: '', events: [], journey: { facts: {}, budget: r.budget || '', timeline: r.timeline || '', country: r.country || '' },
    };
    const inbox = db.collection('journeyLog').doc(ALPHA_UID).collection('inbox').doc(id);
    try { await inbox.create({ lead: JSON.stringify(lead), at: Timestamp.now() }); }
    catch (e) { if (e.code === 6 || /already exists/i.test(e.message)) return res.status(200).send('Duplicate'); throw e; }
    // E1 goes out immediately; the tracker adds the lead next time it is open.
    try {
      const { data } = await loadWorkspace();
      const conn = await connection();
      if (data.journey?.activatedAt && conn) {
        const { computeEvents } = await loadEngine();
        const e1 = computeEvents({ lead, settings: data.journey, sent: await loadSent() }).find(e => e.key === 'E1');
        if (e1 && e1.status === 'due' && e1.mode === 'auto' && (data.journey.rules?.E1?.enabled !== false)) await deliver({ conn, lead, event: e1, subject: e1.subject, body: e1.body, by: 'auto' });
      }
    } catch (e) { console.error('Enquiry acknowledgement not sent', id, e.message); }
    return res.status(200).send('OK');
  });

  return { sendJourneyEmail, journeyTick, ingestEnquiry };
}

module.exports = { makeJourney, validateOutgoing, SERVICE_NAMES, COUNTRY_TZ };

// Agent HQ bridge: the Studio app (signed in as the owner) reads the agents' Supabase
// tables and decides approvals through these callables. The Supabase secret key lives
// only here, as a Firebase secret; it never reaches the browser.
// - hqSnapshot: approvals, tasks, runs, events, reports and scraped prospects in one call.
// - decideApproval: approve / reject / request changes. Approved emails are sent once from
//   the connected Gmail (idempotent, suppression list re-checked at send time).
// - recordApprovalExecution: after HQ runs an existing function (quotation, meeting,
//   onboarding brief) for an approved item, stores the outcome on the approval.
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const { Timestamp } = require('firebase-admin/firestore');
const { createHash } = require('node:crypto');

const SUPABASE_URL = defineSecret('HQ_SUPABASE_URL');
const SUPABASE_KEY = defineSecret('HQ_SUPABASE_SECRET_KEY');
const hash = (s) => createHash('sha256').update(s).digest('hex');

const { EMAIL, FUNCTION_KINDS, UUID, isSuppressedBy, planDecision, supabase } = require('./hqCore.cjs');

function makeHq({ db, ALPHA_UID, client, decrypt, CLIENT_ID, CLIENT_SECRET, ENCRYPTION_KEY, fetchImpl }) {
  const requireOwner = (request) => {
    if (request.auth?.uid !== ALPHA_UID) throw new HttpsError('permission-denied', 'Only the workspace owner can use Agent HQ.');
  };
  const sb = () => supabase({ url: SUPABASE_URL.value(), key: SUPABASE_KEY.value(), fetchImpl });
  const opts = { region: 'us-central1', secrets: [SUPABASE_URL, SUPABASE_KEY] };
  const mailOpts = { region: 'us-central1', secrets: [SUPABASE_URL, SUPABASE_KEY, CLIENT_ID, CLIENT_SECRET, ENCRYPTION_KEY] };

  const event = (s, agent, type, summary, refId) => s.insert('agent_events', [{
    agent, type, summary: String(summary).slice(0, 500), ref_table: 'approvals', ref_id: refId,
  }]).catch((e) => console.error('HQ event log failed', e.message));

  const hqSnapshot = onCall(opts, async (request) => {
    requireOwner(request);
    const s = sb();
    const since = new Date(Date.now() - 45 * 86400_000).toISOString();
    try {
      const [approvals, tasks, runs, events, reports, prospects, scores, pages] = await Promise.all([
        s.select('approvals', `select=*&or=(status.in.(pending,changes_requested,failed),created_at.gte.${since})&order=created_at.desc&limit=150`),
        s.select('agent_tasks', `select=id,created_at,from_agent,to_agent,kind,status,priority,attempts,run_after,due_at,finished_at,error,approval_id,related_table,related_id,result&created_at=gte.${since}&order=created_at.desc&limit=200`),
        s.select('agent_runs', 'select=id,agent,job,started_at,finished_at,ok,llm_calls,llm_model,error,stats&order=started_at.desc&limit=80'),
        s.select('agent_events', 'select=id,created_at,agent,type,summary,ref_table,ref_id&order=created_at.desc&limit=80'),
        s.select('agent_reports', 'select=id,created_at,agent,period,period_start,title,body_md,metrics&order=created_at.desc&limit=12'),
        s.select('prospects', 'select=*&order=created_at.desc&limit=300'),
        s.select('lead_scores', 'select=prospect_id,enquiry_id,fit_score,priority,breakdown,summary,next_step,scored_at&order=scored_at.desc&limit=400'),
        s.select('prospect_pages', 'select=prospect_id,url,title,fetched_at,robots_allowed&order=fetched_at.desc&limit=600'),
      ]);
      return { approvals, tasks, runs, events, reports, prospects, scores, pages, at: new Date().toISOString() };
    } catch (err) {
      console.error('HQ snapshot failed', err.message);
      throw new HttpsError('unavailable', 'Could not load agent data. Check the HQ Supabase secrets.');
    }
  });

  const decideApproval = onCall(mailOpts, async (request) => {
    requireOwner(request);
    const { id, decision, note = '', subject, body, suppress = false } = request.data || {};
    if (typeof id !== 'string' || !UUID.test(id)) throw new HttpsError('invalid-argument', 'Invalid approval.');
    if (typeof note !== 'string' || note.length > 1000) throw new HttpsError('invalid-argument', 'The note is too long.');
    if (decision === 'changes' && !note.trim()) throw new HttpsError('invalid-argument', 'Say what should change.');
    const s = sb();
    const [approval] = await s.select('approvals', `select=*&id=eq.${id}&limit=1`);
    const plan = planDecision(approval, decision);
    if (plan.error) throw new HttpsError(...plan.error);
    const now = new Date().toISOString();
    const edits = {};
    if (typeof subject === 'string' && subject.trim() && subject !== approval.subject) {
      if (subject.length > 200 || /[\r\n]/.test(subject)) throw new HttpsError('invalid-argument', 'Invalid subject.');
      edits.subject = subject.trim();
    }
    if (typeof body === 'string' && body.trim() && body !== approval.body) {
      if (body.length > 10000) throw new HttpsError('invalid-argument', 'The email is too long.');
      edits.body = body;
    }

    if (decision !== 'approve') {
      const changed = await s.update('approvals', `id=eq.${id}&status=eq.${plan.from}`, { status: plan.status, decided_at: now, decided_note: note.trim() || null, ...edits });
      if (!changed?.length) throw new HttpsError('aborted', 'Someone else changed it first. Refresh.');
      if (suppress && decision === 'reject' && approval.to_email && EMAIL.test(approval.to_email)) {
        await s.insert('suppression_list', [{ value: approval.to_email.toLowerCase(), reason: `Rejected in HQ: ${note}`.slice(0, 300) }]).catch(() => {});
      }
      if (approval.ref_table === 'prospects' && approval.ref_id && decision === 'reject') {
        await s.update('prospects', `id=eq.${approval.ref_id}&status=eq.drafted`, { status: suppress ? 'opted-out' : 'not-a-fit' }).catch(() => {});
      }
      await event(s, approval.agent, decision === 'reject' ? 'approval_rejected' : 'changes_requested', `${decision === 'reject' ? 'Rejected' : 'Changes requested'}: ${approval.title}${note ? ` (${note})` : ''}`, id);
      return { status: plan.status };
    }

    // Approve. Claim it first (pending/failed -> approved) so two clicks can't both act.
    const claimed = await s.update('approvals', `id=eq.${id}&status=eq.${plan.from}`, { status: 'approved', decided_at: now, decided_note: note.trim() || null, ...edits });
    if (!claimed?.length) throw new HttpsError('aborted', 'Someone else changed it first. Refresh.');
    const final = claimed[0];
    await event(s, approval.agent, 'approval_approved', `Approved: ${approval.title}`, id);
    if (plan.runFunction) return { status: 'approved', runFunction: plan.runFunction, payload: approval.payload ?? {} };
    if (plan.send !== 'email') return { status: 'approved' };

    // Send the email once from the connected Gmail.
    const fail = async (message, execution) => {
      await s.update('approvals', `id=eq.${id}`, { status: 'failed', execution: { ok: false, error: message, ...execution } }).catch(() => {});
      await event(s, approval.agent, 'approval_failed', `Send failed: ${approval.title} (${message})`, id);
    };
    if (!EMAIL.test(final.to_email ?? '')) { await fail('No valid recipient'); throw new HttpsError('failed-precondition', 'This draft has no valid recipient email.'); }
    const blocked = await s.select('suppression_list', `select=value&value=in.(${encodeURIComponent(`"${final.to_email.toLowerCase()}","${final.to_email.toLowerCase().split('@')[1]}"`)})`);
    if (isSuppressedBy((blocked ?? []).map((r) => r.value), final.to_email)) { await fail('Recipient is on the suppression list'); throw new HttpsError('failed-precondition', 'This address has opted out. Not sent.'); }
    const connection = await db.collection('_privateGoogleConnections').doc(ALPHA_UID).get();
    if (!connection.exists) { await fail('Google not connected'); throw new HttpsError('failed-precondition', 'Connect the Alphacentauric Google account in Settings first.'); }
    const ref = db.collection('_mailEvents').doc(hash(`approval:${id}`));
    const outcome = await db.runTransaction(async (tx) => { const snap = await tx.get(ref); if (snap.exists) return snap.data().status; tx.create(ref, { type: 'agent_approval', approvalId: id, status: 'sending', createdAt: Timestamp.now() }); return 'new'; });
    if (outcome === 'sent') { await s.update('approvals', `id=eq.${id}`, { status: 'sent', executed_at: now }); return { status: 'sent', alreadySent: true }; }
    if (outcome !== 'new') { await fail('Delivery unresolved earlier'); throw new HttpsError('failed-precondition', 'Delivery is unresolved. Check Gmail sent mail before taking further action.'); }
    try {
      const oauth = client(); oauth.setCredentials({ refresh_token: decrypt(connection.data().token) });
      const { google } = require('googleapis'); const { buildMessage } = require('./mail.cjs');
      const raw = buildMessage({ to: final.to_email, subject: final.subject || approval.title, body: final.body });
      const result = await google.gmail({ version: 'v1', auth: oauth }).users.messages.send({ userId: 'me', requestBody: { raw } });
      await ref.update({ status: 'sent', sentAt: Timestamp.now(), messageId: result.data.id || null });
      await s.update('approvals', `id=eq.${id}`, { status: 'sent', executed_at: new Date().toISOString(), execution: { ok: true, via: 'gmail', messageId: result.data.id || null } });
      if (approval.ref_table === 'prospects' && approval.ref_id) await s.update('prospects', `id=eq.${approval.ref_id}`, { status: 'contacted' }).catch(() => {});
      await event(s, approval.agent, 'approval_sent', `Sent: ${approval.title}`, id);
      return { status: 'sent', alreadySent: false };
    } catch (err) {
      console.error('HQ approval delivery unresolved', err.message);
      await ref.update({ status: 'unknown' }).catch(() => {});
      await fail('Delivery could not be confirmed', { via: 'gmail' });
      throw new HttpsError('unknown', 'Delivery could not be confirmed. Check Gmail sent mail before retrying.');
    }
  });

  const recordApprovalExecution = onCall(opts, async (request) => {
    requireOwner(request);
    const { id, ok, result = null, error = null } = request.data || {};
    if (typeof id !== 'string' || !UUID.test(id) || typeof ok !== 'boolean') throw new HttpsError('invalid-argument', 'Invalid request.');
    const s = sb();
    const [approval] = await s.select('approvals', `select=id,agent,title,kind,status&id=eq.${id}&limit=1`);
    if (!approval || approval.status !== 'approved' || !FUNCTION_KINDS[approval.kind]) throw new HttpsError('failed-precondition', 'Nothing to record for this approval.');
    const execution = { ok, via: FUNCTION_KINDS[approval.kind], result: ok ? result : null, error: ok ? null : String(error ?? 'failed').slice(0, 500) };
    await s.update('approvals', `id=eq.${id}&status=eq.approved`, { status: ok ? 'sent' : 'failed', executed_at: new Date().toISOString(), execution });
    await event(s, approval.agent, ok ? 'approval_sent' : 'approval_failed', `${ok ? 'Done' : 'Failed'}: ${approval.title}`, id);
    return { status: ok ? 'sent' : 'failed' };
  });

  // Sales stage changes you make in HQ. "won" hands the client to Toto (Momo's hand-off);
  // "opted-out" adds the address to the suppression list.
  const PROSPECT_STAGES = ['replied', 'meeting', 'won', 'lost', 'not-a-fit', 'opted-out'];
  const updateProspect = onCall(opts, async (request) => {
    requireOwner(request);
    const { id, status } = request.data || {};
    if (typeof id !== 'string' || !UUID.test(id) || !PROSPECT_STAGES.includes(status)) throw new HttpsError('invalid-argument', 'Invalid request.');
    const s = sb();
    const [p] = await s.select('prospects', `select=id,company,status,contact_email,domain&id=eq.${id}&limit=1`);
    if (!p) throw new HttpsError('not-found', 'That prospect no longer exists.');
    await s.update('prospects', `id=eq.${id}`, { status });
    let handoff = false;
    if (status === 'won') {
      const rows = await s.insert('agent_tasks', [{
        from_agent: 'growth', to_agent: 'ops', kind: 'onboard_client', priority: 'high',
        payload: { prospectId: id, company: p.company }, related_table: 'prospects', related_id: id,
        dedupe_key: `onboard_client:${id}`, due_at: new Date(Date.now() + 2 * 86400_000).toISOString(),
      }]).catch((err) => { if (/409/.test(err.message)) return []; throw err; });
      handoff = Boolean(rows?.length);
    }
    if (status === 'opted-out' && p.contact_email) {
      await s.insert('suppression_list', [{ value: p.contact_email.toLowerCase(), reason: 'Marked opted-out in HQ' }]).catch(() => {});
    }
    await s.insert('agent_events', [{ agent: 'human', type: 'prospect_stage', summary: `${p.company}: ${p.status} → ${status}${handoff ? ' (handed to Toto for onboarding)' : ''}`.slice(0, 500), ref_table: 'prospects', ref_id: id }]).catch(() => {});
    return { status, handoff };
  });

  return { hqSnapshot, decideApproval, recordApprovalExecution, updateProspect };
}

module.exports = { makeHq };

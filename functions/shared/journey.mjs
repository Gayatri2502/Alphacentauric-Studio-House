// Client-journey rules engine. Pure functions, no I/O: the tracker uses it to show
// the approval queue and timeline, and the Cloud Functions scheduler uses the same
// code to decide which automatic emails are due. Times are ISO strings in UTC.
import { renderTemplate } from './templates.mjs';

export const STAGES = [
  { id: 'enquiry', n: 1, label: 'Enquiry', legacy: 'new' },
  { id: 'discovery', n: 2, label: 'Discovery', legacy: 'brief' },
  { id: 'proposal', n: 3, label: 'Proposal', legacy: 'quote' },
  { id: 'contract', n: 4, label: 'Contract & deposit', legacy: 'agreement' },
  { id: 'client', n: 5, label: 'Client', legacy: 'advance' },
  { id: 'kickoff', n: 6, label: 'Kickoff', legacy: 'delivery' },
  { id: 'delivery', n: 7, label: 'Delivery', legacy: 'delivery' },
  { id: 'acceptance', n: 8, label: 'Acceptance', legacy: 'handover' },
  { id: 'closed', n: 9, label: 'Closed & aftercare', legacy: 'completed' },
];
export const SIDE_STAGES = [
  { id: 'nurture', label: 'Nurture' },
  { id: 'lost', label: 'Lost' },
  { id: 'on_hold', label: 'On hold' },
  { id: 'cancelled', label: 'Cancelled' },
];

// mode: auto = the scheduler sends it; approve = waits for one click in the tracker.
// reminder: stopped when the client replies after the email it follows up.
// exempt: a confirmation of something the client just did; not counted in the daily cap.
export const EVENTS = [
  { id: 'E1', name: 'Enquiry acknowledgement', stage: 'enquiry', mode: 'auto', exempt: true },
  { id: 'E2', name: 'Discovery call invitation', stage: 'enquiry', mode: 'approve' },
  { id: 'E3', name: 'No-reply nudge', stage: 'enquiry', mode: 'auto', reminder: true },
  { id: 'E4', name: 'Meeting confirmation', stage: 'discovery', mode: 'auto', exempt: true },
  { id: 'E5', name: 'Meeting reminder', stage: 'discovery', mode: 'auto', exempt: true },
  { id: 'E6', name: 'Meeting rescheduled or cancelled', stage: 'discovery', mode: 'auto', exempt: true },
  { id: 'E7', name: 'Meeting recap and brief request', stage: 'discovery', mode: 'approve' },
  { id: 'E8', name: 'Brief reminder', stage: 'discovery', mode: 'auto', reminder: true },
  { id: 'E9', name: 'Mutual NDA for signature', stage: 'discovery', mode: 'approve' },
  { id: 'E10', name: 'NDA reminder', stage: 'discovery', mode: 'auto', reminder: true },
  { id: 'E11', name: 'Proposal and quotation', stage: 'proposal', mode: 'approve' },
  { id: 'E12', name: 'Quote follow-up', stage: 'proposal', mode: 'auto', reminder: true },
  { id: 'E13', name: 'Quote expiring soon', stage: 'proposal', mode: 'auto', reminder: true },
  { id: 'E14', name: 'Quote expired', stage: 'proposal', mode: 'approve' },
  { id: 'E15', name: 'Quote declined, thank you', stage: 'lost', mode: 'approve' },
  { id: 'E16', name: 'Agreement and SOW for signature', stage: 'contract', mode: 'approve' },
  { id: 'E17', name: 'Signature reminder', stage: 'contract', mode: 'auto', reminder: true },
  { id: 'E18', name: 'Deposit invoice', stage: 'contract', mode: 'approve' },
  { id: 'E19', name: 'Deposit reminder', stage: 'contract', mode: 'auto', reminder: true },
  { id: 'E20', name: 'Payment received, welcome aboard', stage: 'client', mode: 'auto', exempt: true },
  { id: 'E21', name: 'Kickoff invitation', stage: 'kickoff', mode: 'approve' },
  { id: 'E22', name: 'Weekly progress update', stage: 'delivery', mode: 'approve' },
  { id: 'E23', name: 'Milestone ready for review', stage: 'delivery', mode: 'approve' },
  { id: 'E24', name: 'Feedback reminder', stage: 'delivery', mode: 'auto', reminder: true },
  { id: 'E25', name: 'Change request', stage: 'delivery', mode: 'approve' },
  { id: 'E26', name: 'Milestone invoice', stage: 'delivery', mode: 'approve' },
  { id: 'E27', name: 'Invoice reminders', stage: 'delivery', mode: 'auto', reminder: true },
  { id: 'E28', name: 'Handover and acceptance', stage: 'acceptance', mode: 'approve' },
  { id: 'E29', name: 'Final invoice and closing', stage: 'acceptance', mode: 'approve' },
  { id: 'E30', name: 'Aftercare check-in and review request', stage: 'closed', mode: 'auto' },
  { id: 'E31', name: 'Project paused or cancelled', stage: 'on_hold', mode: 'approve' },
];
export const EVENT_BY_ID = Object.fromEntries(EVENTS.map(e => [e.id, e]));

export const DEFAULT_SETTINGS = Object.freeze({
  activatedAt: null, // nothing that happened before this moment is ever emailed
  defaultTimezone: 'Europe/London',
  proposalDays: 3,
  ndaTermYears: 2,
  meetingDuration: 30,
  depositPct: 50,
  staleDays: 3, // an automatic email more than this late waits for approval instead
  dailyCap: 1,
  businessHours: { start: 9, end: 17 },
  sender: { name: '', title: '', bookingLink: '', projectLead: '', testimonialLink: '', bankDetails: '', paymentLink: '' },
  rules: {}, // { E3: { enabled: false }, E12: { mode: 'approve' } }
});

export function mergeSettings(s = {}) {
  return { ...DEFAULT_SETTINGS, ...s, businessHours: { ...DEFAULT_SETTINGS.businessHours, ...(s.businessHours || {}) }, sender: { ...DEFAULT_SETTINGS.sender, ...(s.sender || {}) }, rules: { ...(s.rules || {}) } };
}

const DAY = 86400000;
const ms = iso => (iso ? new Date(iso).getTime() : NaN);
const ok = iso => Number.isFinite(ms(iso));
const iso = t => new Date(t).toISOString();
export const addDays = (at, n) => iso(ms(at) + n * DAY);
export function addBusinessDays(at, n) {
  const d = new Date(at);
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n);
  while (left > 0) { d.setUTCDate(d.getUTCDate() + step); if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) left--; }
  return d.toISOString();
}
// A YYYY-MM-DD date counts as the start of that day in UTC.
const dayStart = ymd => (ymd && /^\d{4}-\d{2}-\d{2}$/.test(ymd) ? `${ymd}T00:00:00.000Z` : ymd);

export function isDemoLead(lead) {
  return /demo/i.test(lead?.name || '') || /@example\.(com|org|net)$/i.test(lead?.email || '') || /^demo-/.test(lead?.id || '');
}
export const validEmail = e => typeof e === 'string' && /^[^\s@<>\r\n]+@[^\s@<>\r\n]+\.[^\s@<>\r\n]+$/.test(e);

const facts = lead => lead?.journey?.facts || {};
const invoicesOf = (f, kind) => (f.invoices || []).filter(i => i.kind === kind);
export function conversionAt(lead) {
  const f = facts(lead);
  return f.convertedAt || invoicesOf(f, 'deposit').find(i => i.paidAt)?.paidAt || null;
}

export function deriveStage(lead, now = new Date().toISOString(), sent = {}) {
  const f = facts(lead);
  if (f.status === 'cancelled') return 'cancelled';
  if (f.status === 'paused') return 'on_hold';
  if (invoicesOf(f, 'final').some(i => i.paidAt)) return 'closed';
  if (f.handoverAt) return 'acceptance';
  const converted = conversionAt(lead);
  if (converted) {
    if (f.kickoffDoneAt) return 'delivery';
    if (sent[`${lead.id}|E21`]) return 'kickoff';
    return 'client';
  }
  if (f.lostAt || f.quote?.declinedAt) return 'lost';
  let stage = 'enquiry';
  if (f.meeting?.bookedAt || f.callDoneAt) stage = 'discovery';
  if (f.quote?.readyAt) stage = 'proposal';
  if (f.quote?.acceptedAt) stage = 'contract';
  if (['enquiry', 'discovery', 'proposal'].includes(stage)) {
    const last = lastActivity(lead, sent);
    if (last && ms(now) - ms(last) > 30 * DAY) return 'nurture';
  }
  return stage;
}

export function lastActivity(lead, sent = {}) {
  const times = [lead.createdAt && dayStart(lead.createdAt), lead.journey?.lastClientReplyAt];
  const walk = v => {
    if (!v) return;
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) times.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(facts(lead));
  for (const [k, r] of Object.entries(sent)) if (k.startsWith(`${lead.id}|`)) times.push(r.at);
  return times.filter(ok).sort().at(-1) || null;
}

export const legacyStage = stageId => STAGES.find(s => s.id === stageId)?.legacy || null;

// ---- formatting ---------------------------------------------------------------
export function tzOf(lead, settings) {
  const tz = lead?.timezone || settings.defaultTimezone || 'UTC';
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); return tz; } catch { return 'UTC'; }
}
export const fmtUsd = n => (Number.isFinite(Number(n)) && n !== '' && n !== null ? Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '');
export function fmtDate(at, tz = 'UTC') {
  if (!at) return '';
  const t = /^\d{4}-\d{2}-\d{2}$/.test(at) ? `${at}T12:00:00Z` : at;
  if (!ok(t)) return '';
  return new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: /^\d{4}-\d{2}-\d{2}$/.test(at) ? 'UTC' : tz });
}
export function fmtTime(at, tz = 'UTC') {
  if (!ok(at)) return '';
  return new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
}

export function inBusinessHours(now, tz, hours = DEFAULT_SETTINGS.businessHours) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(now)).map(p => [p.type, p.value]));
  const hour = Number(parts.hour);
  return !['Sat', 'Sun'].includes(parts.weekday) && hour >= hours.start && hour < hours.end;
}

// ---- context: what fills the {{placeholders}} ----------------------------------
export function buildContext(lead, settings, extra = {}, sent = {}) {
  const s = mergeSettings(settings);
  const f = facts(lead);
  const tz = tzOf(lead, s);
  const q = f.quote || {};
  const total = Number(q.total);
  const first = (lead.firstName || (lead.name || '').trim().split(/\s+/)[0] || '').trim();
  const meeting = f.meeting || {};
  const finalPaid = invoicesOf(f, 'final').find(i => i.paidAt)?.paidAt;
  const sentAt = key => sent[`${lead.id}|${key}`]?.at;
  return {
    first_name: first,
    service: lead.service || '',
    company_for: lead.company ? ` at ${lead.company}` : '',
    company_or_business: lead.company || 'your business',
    project_name: f.projectName || lead.projectName || (lead.company ? `the ${lead.company} project` : 'your project'),
    client_timezone: tz.replace(/_/g, ' '),
    sender_name: s.sender.name,
    sender_title: s.sender.title,
    booking_link: s.sender.bookingLink,
    project_lead_name: s.sender.projectLead || s.sender.name,
    testimonial_link: s.sender.testimonialLink,
    bank_details: s.sender.bankDetails,
    proposal_days: s.proposalDays,
    nda_term_years: s.ndaTermYears,
    meeting_title: meeting.title || 'Discovery call with Alphacentauric Studio',
    meeting_date_local: fmtDate(meeting.start, tz),
    meeting_time_local: fmtTime(meeting.start, tz),
    meeting_duration: meeting.start && meeting.end ? Math.round((ms(meeting.end) - ms(meeting.start)) / 60000) : s.meetingDuration,
    meet_link: meeting.meetUrl || '',
    call_summary: f.callSummary || '',
    brief_sent_date: fmtDate(sentAt('E7'), tz),
    nda_link: f.ndaLink || '',
    quote_number: q.number || '',
    quote_total_usd: fmtUsd(q.total),
    quote_scope: q.scope || '',
    timeline_weeks: q.timelineWeeks || '',
    quote_valid_until: fmtDate(q.validUntil, tz),
    proposal_link: q.link || '',
    recommendation: q.recommendation || '',
    payment_schedule: Number.isFinite(total) && total > 0 && total < 2500 ? '50% to start, 50% on acceptance' : '50% to start, 30% at the mid-project milestone, 20% on acceptance',
    deposit_pct: s.depositPct,
    agreement_link: f.agreementLink || '',
    planned_start: fmtDate(f.plannedStart, tz),
    first_milestone: (f.milestones || [])[0]?.name || '',
    certificate_link: f.certificateLink || '',
    handover_items: f.handoverItems || '',
    early_results: f.earlyResults || '',
    support_end_date: finalPaid ? fmtDate(addDays(finalPaid, 30), tz) : '',
    payment_link: s.sender.paymentLink,
    ...extra,
  };
}

const invoiceCtx = (inv, s, tz) => ({ invoice_number: inv.number || '', amount_usd: fmtUsd(inv.amount), due_date: fmtDate(inv.dueDate, tz), payment_link: inv.paymentLink || s.sender.paymentLink || '', receipt_number: inv.receipt || '' });

// ---- rules: which emails exist for this lead, and when they are due ------------
function occurrences(lead, s, sent, now) {
  const f = facts(lead);
  const tz = tzOf(lead, s);
  const out = [];
  const sentAt = key => sent[`${lead.id}|${key}`]?.at || null;
  const add = (eventId, key, dueAt, opts = {}) => { if (ok(dueAt)) out.push({ eventId, key, dueAt: iso(ms(dueAt)), template: opts.template || eventId, ctx: opts.ctx || {}, anchorAt: opts.anchorAt || null, stop: opts.stop || null, mode: opts.mode || null }); };
  const reminders = (eventId, parentKey, offsets, unit, stop, extra = {}) => {
    const parent = sentAt(parentKey);
    if (!parent) return;
    offsets.forEach((n, i) => add(eventId, `${eventId}:${extra.item || 'x'}:${i + 1}`, unit === 'business' ? addBusinessDays(parent, n) : addDays(parent, n), { anchorAt: parent, stop, ...extra }));
  };

  // Stage 1
  if (lead.createdAt) add('E1', 'E1', lead.receivedAt || dayStart(lead.createdAt));
  if (f.qualifiedAt) add('E2', 'E2', f.qualifiedAt);
  reminders('E3', 'E2', [3], 'business', (f.meeting?.bookedAt || f.callDoneAt) ? 'Call booked' : null);

  // Stage 2: meetings
  const m = f.meeting;
  if (m?.bookedAt && m.status !== 'cancelled') add('E4', `E4:${m.id || 'm'}`, m.bookedAt);
  if (m?.start && m.status !== 'cancelled' && ms(m.start) > ms(now)) add('E5', `E5:${m.id || 'm'}:${m.start}`, addDays(m.start, -1));
  if (m?.changedAt && ['rescheduled', 'cancelled'].includes(m.status)) add('E6', `E6:${m.id || 'm'}:${m.changedAt}`, m.changedAt, { ctx: { rescheduled_or_cancelled: m.status, new_meeting_date_local: m.status === 'rescheduled' ? `${fmtDate(m.start, tz)} at ${fmtTime(m.start, tz)}` : '', rebook_link: m.status === 'cancelled' ? s.sender.bookingLink : '' } });
  if (f.callDoneAt) add('E7', 'E7', f.callDoneAt);
  reminders('E8', 'E7', [3, 7], 'business', f.briefReceivedAt ? 'Brief received' : null);
  if (f.ndaNeededAt) add('E9', 'E9', f.ndaNeededAt);
  reminders('E10', 'E9', [3, 7], 'business', f.ndaSignedAt ? 'NDA signed' : null);

  // Stage 3: proposal
  const q = f.quote || {};
  const decided = q.acceptedAt ? 'Quote accepted' : q.declinedAt ? 'Quote declined' : null;
  if (q.readyAt) add('E11', `E11:${q.number || 'q'}`, q.readyAt);
  const qKey = `E11:${q.number || 'q'}`;
  reminders('E12', qKey, [3, 7], 'business', decided, { item: q.number || 'q' });
  if (sentAt(qKey) && q.validUntil) {
    const end = dayStart(q.validUntil);
    add('E13', `E13:${q.number || 'q'}`, addDays(end, -3), { anchorAt: sentAt(qKey), stop: decided });
    add('E14', `E14:${q.number || 'q'}`, addDays(end, 1), { stop: decided });
  }
  if (q.declinedAt) add('E15', 'E15', q.declinedAt);

  // Stage 4: contract and deposit
  if (q.acceptedAt) add('E16', 'E16', q.acceptedAt);
  reminders('E17', 'E16', [3, 7, 14], 'business', f.agreementSignedAt ? 'Agreement signed' : null);
  for (const inv of f.invoices || []) {
    const ctx = invoiceCtx(inv, s, tz);
    const paid = inv.paidAt ? 'Invoice paid' : null;
    if (inv.kind === 'deposit') {
      if (inv.issuedAt) add('E18', `E18:${inv.id}`, inv.issuedAt, { ctx });
      if (sentAt(`E18:${inv.id}`) && inv.dueDate) [3, 7, 14].forEach((n, i) => add('E19', `E19:${inv.id}:${i + 1}`, addDays(dayStart(inv.dueDate), n), { ctx, anchorAt: sentAt(`E18:${inv.id}`), stop: paid }));
    } else {
      const parentId = inv.kind === 'final' ? 'E29' : 'E26';
      const ms_ = (f.milestones || []).find(x => x.id === inv.milestoneId);
      if (inv.issuedAt) add(parentId, `${parentId}:${inv.id}`, inv.issuedAt, { ctx: { ...ctx, milestone_name: ms_?.name || '', next_milestone: nextMilestone(f, inv.milestoneId) } });
      const parent = sentAt(`${parentId}:${inv.id}`);
      if (parent && inv.dueDate) {
        const due = dayStart(inv.dueDate);
        [['E27a', -3], ['E27b', 0], ['E27c', 7], ['E27d', 14]].forEach(([tpl, n]) => add('E27', `E27:${inv.id}:${tpl}`, addDays(due, n), { template: tpl, ctx, anchorAt: parent, stop: paid, mode: tpl === 'E27d' ? 'approve' : null }));
      }
    }
  }

  // Stage 5 and 6
  const converted = conversionAt(lead);
  if (converted) {
    const dep = invoicesOf(f, 'deposit').find(i => i.paidAt) || {};
    add('E20', 'E20', converted, { ctx: invoiceCtx(dep, s, tz) });
    add('E21', 'E21', converted);
  }

  // Stage 7: delivery
  if (converted && f.kickoffDoneAt && !f.handoverAt && !f.status) {
    const friday = lastFriday(now);
    if (ms(friday) >= ms(dayStart(f.kickoffDoneAt.slice(0, 10)))) add('E22', `E22:${friday.slice(0, 10)}`, friday, { ctx: { week_ending: fmtDate(friday.slice(0, 10), tz) } });
  }
  for (const mile of f.milestones || []) {
    const ctx = { milestone_name: mile.name || '', review_link: mile.reviewLink || '', feedback_due: fmtDate(mile.feedbackDue, tz), milestone_deliverables: mile.deliverables || '', acceptance_checklist: mile.criteria || '' };
    if (mile.deliveredAt) add('E23', `E23:${mile.id}`, mile.deliveredAt, { ctx });
    reminders('E24', `E23:${mile.id}`, [3, 7], 'business', (mile.feedbackAt || mile.acceptedAt) ? 'Feedback received' : null, { item: mile.id, ctx: { ...ctx, review_sent_date: fmtDate(sentAt(`E23:${mile.id}`), tz) } });
  }
  for (const c of f.changes || []) {
    if (c.raisedAt) add('E25', `E25:${c.id}`, c.raisedAt, { ctx: { cr_number: c.number || '', change_title: c.title || '', change_summary: c.summary || '', cost_impact_usd: fmtUsd(c.cost), timeline_impact: c.timeline || '', change_link: c.link || '' } });
  }

  // Stage 8 and 9
  if (f.handoverAt) add('E28', 'E28', f.handoverAt);
  const finalPaid = invoicesOf(f, 'final').find(i => i.paidAt)?.paidAt;
  if (finalPaid) {
    add('E30', 'E30:a', addDays(finalPaid, 7), { template: 'E30a' });
    add('E30', 'E30:b', addDays(finalPaid, 25), { template: 'E30b' });
  }
  if (['paused', 'cancelled'].includes(f.status) && f.statusChangedAt) {
    add('E31', `E31:${f.status}:${f.statusChangedAt}`, f.statusChangedAt, { template: f.status === 'paused' ? 'E31pause' : 'E31cancel', ctx: { effective_date: fmtDate(f.statusChangedAt, tz), completed_summary: f.statusNote || '', billing_note: f.billingNote || '' } });
  }
  return out;
}

function nextMilestone(f, currentId) {
  const list = f.milestones || [];
  const i = list.findIndex(x => x.id === currentId);
  return list[i + 1]?.name || '';
}
export function lastFriday(now) {
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString();
}

// Every email for one lead with its status:
// sent | skipped | disabled | blocked | stopped | scheduled | due.
// For due emails, `mode` says whether the scheduler may send it (auto) or it waits for you (approve).
export function computeEvents({ lead, settings, sent = {}, now = new Date().toISOString(), fields = {} }) {
  const s = mergeSettings(settings);
  const f = facts(lead);
  const result = [];
  for (const o of occurrences(lead, s, sent, now)) {
    const def = EVENT_BY_ID[o.eventId];
    const rule = s.rules[o.eventId] || {};
    const record = sent[`${lead.id}|${o.key}`];
    const ctx = buildContext(lead, s, { ...o.ctx, ...(fields[o.key] || {}) }, sent);
    const rendered = renderTemplate(o.template, ctx);
    let status = 'due';
    let reason = '';
    let mode = o.mode || rule.mode || def.mode;
    if (record) { status = record.status === 'sent' ? 'sent' : record.status === 'skipped' ? 'skipped' : 'unconfirmed'; if (status === 'unconfirmed') reason = 'Delivery unconfirmed: check Gmail sent mail'; }
    else if (lead.journey?.skipped?.[o.key]) { status = 'skipped'; }
    else if (rule.enabled === false) { status = 'disabled'; reason = 'Rule switched off'; }
    else if (s.activatedAt && ms(o.dueAt) < ms(s.activatedAt) && o.eventId !== 'E1') { status = 'skipped'; reason = 'Before automation was switched on'; }
    else if (s.activatedAt && o.eventId === 'E1' && ms(o.dueAt) < ms(s.activatedAt) - DAY) { status = 'skipped'; reason = 'Before automation was switched on'; }
    else if (o.stop) { status = 'stopped'; reason = o.stop; }
    else if (def.reminder && lead.journey?.lastClientReplyAt && o.anchorAt && ms(lead.journey.lastClientReplyAt) > ms(o.anchorAt)) { status = 'stopped'; reason = 'Client replied'; }
    else if (isDemoLead(lead)) { status = 'blocked'; reason = 'Demo or example lead'; }
    else if (!validEmail(lead.email)) { status = 'blocked'; reason = 'No valid client email'; }
    else if (lead.journey?.paused) { status = 'blocked'; reason = 'Automation paused for this client'; }
    else if (f.status && o.eventId !== 'E31') { status = 'blocked'; reason = f.status === 'paused' ? 'Project on hold' : 'Project cancelled'; }
    else if (ms(o.dueAt) > ms(now)) { status = 'scheduled'; }
    if (status === 'due' && mode === 'auto') {
      if (rendered.missing.length) { mode = 'approve'; reason = `Needs details: ${rendered.missing.join(', ')}`; }
      else if (ms(now) - ms(o.dueAt) > s.staleDays * DAY) { mode = 'approve'; reason = 'Overdue by more than a few days; check before sending'; }
    }
    result.push({ leadId: lead.id, key: o.key, eventId: o.eventId, name: def.name, template: o.template, dueAt: o.dueAt, status, mode, reason, sentAt: record?.at || null, exempt: !!def.exempt, ctx: o.ctx, ...rendered });
  }
  return result.sort((a, b) => ms(a.dueAt) - ms(b.dueAt));
}

// What the scheduler may send right now for one lead, respecting business hours
// in the client's time zone and the one-email-a-day cap.
export function autoSendable({ lead, settings, sent = {}, now = new Date().toISOString() }) {
  const s = mergeSettings(settings);
  if (!s.activatedAt) return [];
  const tz = tzOf(lead, s);
  const due = computeEvents({ lead, settings: s, sent, now }).filter(e => e.status === 'due' && e.mode === 'auto');
  const recent = Object.entries(sent).filter(([k, r]) => k.startsWith(`${lead.id}|`) && r.status !== 'skipped' && ms(now) - ms(r.at) < DAY && !EVENT_BY_ID[r.eventId]?.exempt).length;
  let budget = Math.max(0, s.dailyCap - recent);
  const out = [];
  for (const e of due) {
    const hoursOk = e.eventId === 'E1' || inBusinessHours(now, tz, s.businessHours);
    if (!hoursOk) continue;
    if (e.exempt) { out.push(e); continue; }
    if (budget > 0) { out.push(e); budget--; }
  }
  return out;
}

export function sentKey(leadId, key) { return `${leadId}|${key}`; }

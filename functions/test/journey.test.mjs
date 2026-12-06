import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEvents, autoSendable, deriveStage, addBusinessDays, inBusinessHours, EVENTS, sentKey } from '../shared/journey.mjs';
import { TEMPLATES, renderTemplate } from '../shared/templates.mjs';

const settings = { activatedAt: '2026-12-01T00:00:00Z', sender: { name: 'Alex', bookingLink: 'https://cal.example/alpha', paymentLink: 'https://pay.example/x' } };
const base = (facts = {}, extra = {}) => ({ id: 'L1', name: 'Jordan Lee', company: 'Northwind', email: 'jordan@northwind.io', service: 'SaaS web app', createdAt: '2026-12-07', timezone: 'America/New_York', journey: { facts }, ...extra });
const sentMap = entries => Object.fromEntries(entries.map(([k, at]) => [sentKey('L1', k), { at, status: 'sent', eventId: k.split(':')[0] }]));
const find = (list, key) => list.find(e => e.key === key);

test('31 events are defined and every template renders with a subject', () => {
  assert.equal(EVENTS.length, 31);
  for (const id of Object.keys(TEMPLATES)) assert.ok(renderTemplate(id, {}).subject.length > 5, id);
});

test('optional lines drop out and required placeholders are reported', () => {
  const r = renderTemplate('E1', { first_name: 'Jordan', service: 'SaaS', sender_name: 'Alex' });
  assert.ok(!r.body.includes('Book a call'));
  assert.ok(!r.body.includes('[booking_link]'));
  assert.deepEqual(r.missing, []);
  const q = renderTemplate('E11', { first_name: 'Jordan' });
  assert.ok(q.missing.includes('quote_total_usd'));
});

test('E1 is due for a new lead, and old leads from before activation are skipped', () => {
  const now = '2026-12-07T15:00:00Z';
  assert.equal(find(computeEvents({ lead: base(), settings, now }), 'E1').status, 'due');
  const old = computeEvents({ lead: base({}, { createdAt: '2026-11-01' }), settings, now });
  assert.equal(find(old, 'E1').status, 'skipped');
});

test('reminders follow the parent send, stop on the stop condition and on a client reply', () => {
  const now = '2026-12-20T15:00:00Z';
  const sent = sentMap([['E7', '2026-12-07T15:00:00Z']]);
  let ev = computeEvents({ lead: base({ callDoneAt: '2026-12-07T14:00:00Z', callSummary: 'x' }), settings, sent, now });
  assert.equal(find(ev, 'E8:x:1').dueAt, addBusinessDays('2026-12-07T15:00:00Z', 3));
  assert.equal(find(ev, 'E8:x:1').status, 'due');
  ev = computeEvents({ lead: base({ callDoneAt: '2026-12-07T14:00:00Z', briefReceivedAt: '2026-12-08T10:00:00Z' }), settings, sent, now });
  assert.equal(find(ev, 'E8:x:1').status, 'stopped');
  const replied = base({ callDoneAt: '2026-12-07T14:00:00Z' });
  replied.journey.lastClientReplyAt = '2026-12-08T09:00:00Z';
  ev = computeEvents({ lead: replied, settings, sent, now });
  assert.equal(find(ev, 'E8:x:2').reason, 'Client replied');
});

test('money and legal emails always wait for approval', () => {
  const now = '2026-12-10T15:00:00Z';
  const lead = base({ quote: { number: 'Q-1', total: 4800, readyAt: '2026-12-09T10:00:00Z', acceptedAt: '2026-12-10T10:00:00Z' } });
  const ev = computeEvents({ lead, settings, now });
  assert.equal(find(ev, 'E11:Q-1').mode, 'approve');
  assert.equal(find(ev, 'E16').mode, 'approve');
});

test('an automatic email with missing details or sent too late waits for approval', () => {
  const lead = base({ meeting: { id: 'm1', bookedAt: '2026-12-07T10:00:00Z', start: '2026-12-09T15:00:00Z', end: '2026-12-09T15:30:00Z' } });
  const ev = computeEvents({ lead, settings, now: '2026-12-07T15:00:00Z' });
  assert.equal(find(ev, 'E4:m1').mode, 'auto');
  const late = computeEvents({ lead, settings, now: '2026-12-08T23:00:00Z' });
  assert.equal(find(late, 'E5:m1:2026-12-09T15:00:00Z').status, 'due');
});

test('deposit payment converts the lead and triggers the welcome email', () => {
  const lead = base({ quote: { number: 'Q-1', total: 4800, readyAt: '2026-12-09T10:00:00Z', acceptedAt: '2026-12-10T10:00:00Z' }, agreementSignedAt: '2026-12-11T10:00:00Z', invoices: [{ id: 'i1', kind: 'deposit', number: 'INV-1', amount: 2400, dueDate: '2026-12-18', issuedAt: '2026-12-11T11:00:00Z', paidAt: '2026-12-14T09:00:00Z' }] });
  assert.equal(deriveStage(lead, '2026-12-14T10:00:00Z'), 'client');
  const ev = computeEvents({ lead, settings, now: '2026-12-14T15:00:00Z' });
  assert.equal(find(ev, 'E20').status, 'due');
  assert.equal(find(ev, 'E20').mode, 'auto');
  assert.ok(find(ev, 'E20').body.includes('2,400 USD'));
});

test('invoice reminders run before and after the due date and the 14-day one needs approval', () => {
  const lead = base({ invoices: [{ id: 'i2', kind: 'milestone', number: 'INV-2', amount: 1440, dueDate: '2026-12-20', issuedAt: '2026-12-10T10:00:00Z' }] });
  const sent = sentMap([['E26:i2', '2026-12-10T12:00:00Z']]);
  const ev = computeEvents({ lead, settings, sent, now: '2027-01-04T15:00:00Z' });
  assert.equal(find(ev, 'E27:i2:E27a').dueAt, '2026-12-17T00:00:00.000Z');
  assert.equal(find(ev, 'E27:i2:E27d').mode, 'approve');
  const paid = base({ invoices: [{ ...lead.journey.facts.invoices[0], paidAt: '2026-12-19T10:00:00Z' }] });
  assert.equal(find(computeEvents({ lead: paid, settings, sent, now: '2027-01-04T15:00:00Z' }), 'E27:i2:E27c').status, 'stopped');
});

test('demo leads, paused automation and missing email never send', () => {
  const now = '2026-12-07T15:00:00Z';
  assert.equal(find(computeEvents({ lead: base({}, { name: 'DEMO 01 Client' }), settings, now }), 'E1').status, 'blocked');
  assert.equal(find(computeEvents({ lead: base({}, { email: '' }), settings, now }), 'E1').status, 'blocked');
  const p = base(); p.journey.paused = true;
  assert.equal(find(computeEvents({ lead: p, settings, now }), 'E1').status, 'blocked');
});

test('scheduler respects business hours and the daily cap', () => {
  const lead = base({ callDoneAt: '2026-12-07T14:00:00Z', ndaNeededAt: '2026-12-07T14:00:00Z' });
  const sent = sentMap([['E1', '2026-12-07T14:00:00Z'], ['E7', '2026-12-07T15:00:00Z'], ['E9', '2026-12-07T15:00:00Z']]);
  // Friday 11 Dec 2026, 07:00 New York: outside hours.
  assert.equal(autoSendable({ lead, settings, sent, now: '2026-12-11T12:00:00Z' }).length, 0);
  // 10:00 New York: E8 and E10 reminders both due, cap allows one.
  assert.equal(autoSendable({ lead, settings, sent, now: '2026-12-11T15:00:00Z' }).length, 1);
  assert.equal(inBusinessHours('2026-12-12T15:00:00Z', 'America/New_York'), false);
  // Nothing at all before automation is switched on.
  assert.equal(autoSendable({ lead, settings: { ...settings, activatedAt: null }, sent, now: '2026-12-11T15:00:00Z' }).length, 0);
});

test('stages follow the facts', () => {
  const now = '2026-12-08T00:00:00Z';
  assert.equal(deriveStage(base(), now), 'enquiry');
  assert.equal(deriveStage(base({ meeting: { bookedAt: '2026-12-07T10:00:00Z' } }), now), 'discovery');
  assert.equal(deriveStage(base({ quote: { readyAt: '2026-12-07T10:00:00Z', declinedAt: '2026-12-07T12:00:00Z' } }), now), 'lost');
  assert.equal(deriveStage(base({ status: 'paused' }), now), 'on_hold');
  assert.equal(deriveStage(base({}, { createdAt: '2026-10-01' }), now), 'nurture');
});

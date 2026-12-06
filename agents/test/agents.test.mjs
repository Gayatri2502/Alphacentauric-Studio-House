import test from 'node:test';
import assert from 'node:assert/strict';
import { core, drainQueue } from '../src/core.mjs';
import { growthAgent, isoWeek } from '../src/growth.mjs';
import { opsAgent } from '../src/ops.mjs';
import { mimiBridge, briefMarkdown } from '../src/mimi.mjs';
import { summarizeTracker } from '../src/tracker.mjs';
import { isDue } from '../src/schedule.mjs';
import { readConfig } from '../src/config.mjs';
import { parseJsonObject, stripThinking, chatModel } from '../src/clients.mjs';
import {
  domainOf, isBlockedDomain, roleEmailsFor, isSuppressed, outreachFooter, canDraftOutreach, lintOutreach,
} from '../src/compliance.mjs';
import { fakeDb, fakeLlm, fakeWeb } from './fakes.mjs';

const quiet = { log() {}, warn() {}, error() {} };
const cfg = readConfig({
  SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SECRET_KEY: 'sb_secret_x',
  SENDER_NAME: 'Test Sender', SENDER_POSTAL_ADDRESS: '1 Example Street, Mumbai 400001, India',
  GROWTH_SEGMENTS: 'dental clinic groups', GROWTH_COUNTRIES: 'United States', GROWTH_SEARCHES_PER_RUN: '1',
});

const goodDraft = {
  subject: 'Online booking for your clinic group',
  body: `Hi Bright Smile team,\n\nI run a small studio that builds booking and reminder automations for multi-location dental practices. ${'One idea for you: an assistant that answers common patient questions on your site and books straight into your calendar, so fewer calls are missed after hours. '.repeat(2)}\n\nWould a short example be useful?`,
};

test('compliance: domains, role emails, suppression, footer', () => {
  assert.equal(domainOf('https://www.Example.com/contact'), 'example.com');
  assert.equal(isBlockedDomain('uk.linkedin.com'), true);
  assert.equal(isBlockedDomain('brightsmile.com'), false);
  assert.deepEqual(roleEmailsFor('brightsmile.com', 'Mail info@brightsmile.com or jane.doe@brightsmile.com or info@gmail.com.'), ['info@brightsmile.com']);
  const s = new Set(['blocked.com', 'hello@x.com']);
  assert.equal(isSuppressed(s, 'info@blocked.com'), true);
  assert.equal(isSuppressed(s, 'hello@x.com'), true);
  assert.equal(isSuppressed(s, 'info@x.com'), false);
  const f = outreachFooter(cfg.sender);
  assert.match(f, /1 Example Street/);
  assert.match(f, /commercial message/);
  assert.match(f, /unsubscribe/);
  assert.match(canDraftOutreach({ postalAddress: '' }), /CAN-SPAM/);
  assert.deepEqual(lintOutreach(goodDraft), []);
  assert.ok(lintOutreach({ subject: 'RE: quick question', body: goodDraft.body }).length);
  assert.ok(lintOutreach({ subject: 'Hi', body: `${goodDraft.body} 100% guaranteed` }).length);
});

test('clients: JSON extraction and <think> stripping', async () => {
  assert.deepEqual(parseJsonObject('Sure! ```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJsonObject('Here: {"a": {"b": 2}} done'), { a: { b: 2 } });
  assert.equal(stripThinking('<think>hmm</think> ready'), 'ready');
  // chatModel.json retries once with the validation error.
  let n = 0;
  const fetchImpl = async () => new Response(JSON.stringify({ choices: [{ message: { content: n++ === 0 ? '{"x": "bad"}' : '{"x": 3}' } }] }));
  const llm = chatModel({ baseUrl: 'http://m/v1', model: 'm', apiKey: 'k', fetchImpl });
  const v = await llm.json('sys', 'user', (o) => (Number.isInteger(o.x) ? null : 'x must be an integer'));
  assert.equal(v.x, 3);
  assert.equal(llm.calls, 2);
});

test('growth: scores only unscored enquiries and never touches enquiries', async () => {
  const db = fakeDb({
    enquiries: [
      { id: 'e1', created_at: new Date().toISOString(), company: 'Acme', country: 'US', service: 'ai-agents', budget: '3k-8k', timeline: 'asap', message: 'We need an AI agent for support tickets', status: 'new' },
      { id: 'e2', created_at: new Date().toISOString(), company: 'Old', country: 'UK', service: 'website', budget: 'under-1k', timeline: 'exploring', message: 'Just looking around for now thanks', status: 'new' },
    ],
    lead_scores: [{ enquiry_id: 'e2', fit_score: 10, priority: 'cold', summary: 'x' }],
  });
  const c = core(db);
  const llm = fakeLlm({ 'Score how good': () => ({ fit_score: 85, priority: 'hot', summary: 'Clear need', next_step: 'Call' }) });
  const g = growthAgent({ db, c, llm, web: { enabled: false }, cfg, log: quiet });
  assert.deepEqual(await g.qualifyEnquiries(), { scored: 1 });
  assert.equal(db.tables.lead_scores.find((s) => s.enquiry_id === 'e1').priority, 'hot');
  assert.equal(db.tables.enquiries[0].status, 'new');
  assert.match(db.tables.agent_events[0].summary, /HOT lead/);
});

test('growth: prospect search keeps businesses with a role inbox, skips blocked sites and sole traders', async () => {
  const db = fakeDb({ suppression_list: [{ value: 'optedout.com' }] });
  const c = core(db);
  const web = fakeWeb({
    'https://brightsmile.com': { title: 'Bright Smile Dental', content: 'Five locations. ', links: ['https://brightsmile.com/contact-us'] },
    'https://brightsmile.com/contact-us': { content: 'Email info@brightsmile.com or dr.lee@brightsmile.com' },
    'https://solodentist.com': { title: 'Dr Solo', content: 'hello@solodentist.com' },
    'https://optedout.com': { title: 'Opted', content: 'info@optedout.com' },
  }, [
    { url: 'https://www.linkedin.com/company/x' },
    { url: 'https://brightsmile.com/' },
    { url: 'https://solodentist.com' },
    { url: 'https://optedout.com' },
  ]);
  const llm = fakeLlm({
    'You qualify B2B prospects': ([, u]) => (u.content.includes('Dr Solo')
      ? { company: 'Dr Solo', is_business: true, is_sole_trader: true, industry: 'dental', country: 'US', fit_score: 70, fit_reason: 'x' }
      : { company: 'Bright Smile Dental', is_business: true, is_sole_trader: false, industry: 'dental', country: 'United States', fit_score: 80, fit_reason: 'Five clinics, phone booking only' }),
  });
  const g = growthAgent({ db, c, llm, web, cfg, log: quiet });
  const res = await g.findProspects();
  assert.equal(res.found, 1);
  const [p] = db.tables.prospects;
  assert.equal(p.domain, 'brightsmile.com');
  assert.equal(p.contact_email, 'info@brightsmile.com');
  assert.equal(p.contact_source, 'https://brightsmile.com/contact-us');
});

test('growth: drafts go to approvals with the legal footer, respect the daily limit and opt-outs', async () => {
  const db = fakeDb({
    prospects: [
      { id: 'p1', company: 'Bright Smile', domain: 'brightsmile.com', website: 'https://brightsmile.com', contact_email: 'info@brightsmile.com', fit_score: 80, status: 'new' },
      { id: 'p2', company: 'Gone', domain: 'gone.com', website: 'https://gone.com', contact_email: 'info@gone.com', fit_score: 90, status: 'new' },
      { id: 'p3', company: 'Low', domain: 'low.com', website: 'https://low.com', contact_email: 'info@low.com', fit_score: 30, status: 'new' },
    ],
    suppression_list: [{ value: 'info@gone.com' }],
  });
  const c = core(db);
  const llm = fakeLlm({ 'first-contact B2B emails': () => goodDraft });
  const g = growthAgent({ db, c, llm, web: { enabled: false }, cfg, log: quiet });
  assert.deepEqual(await g.draftOutreach(), { drafted: 1 });
  const [a] = db.tables.approvals;
  assert.equal(a.kind, 'outreach_email');
  assert.equal(a.status, 'pending');
  assert.equal(a.to_email, 'info@brightsmile.com');
  assert.match(a.body, /1 Example Street/);
  assert.equal(db.tables.prospects.find((p) => p.id === 'p2').status, 'opted-out');
  assert.equal(db.tables.prospects.find((p) => p.id === 'p3').status, 'new');
  // Without a postal address nothing is drafted.
  const g2 = growthAgent({ db: fakeDb(), c: core(fakeDb()), llm, web: { enabled: false }, cfg: { ...cfg, sender: { ...cfg.sender, postalAddress: '' } }, log: quiet });
  assert.match((await g2.draftOutreach()).skipped, /CAN-SPAM/);
});

test('mimi bridge: drafted posts become events, DM handoffs become Growth tasks once', async () => {
  const db = fakeDb();
  const c = core(db);
  const mimi = { enabled: true, posts: async () => [{ id: 'p1', status: 'drafted' }, { id: 'p2', status: 'published' }], handoffs: async () => [{ key: 'ig:123', notes: [{ summary: 'Asked for pricing' }] }] };
  const bridge = mimiBridge({ c, mimi, cfg, log: quiet });
  assert.deepEqual(await bridge.sync(), { posts: 2, newDrafts: 1, newHandoffs: 1 });
  assert.deepEqual(await bridge.sync(), { posts: 2, newDrafts: 0, newHandoffs: 0 });
  const g = growthAgent({ db, c, llm: fakeLlm({}), web: { enabled: false }, cfg, log: quiet });
  assert.equal(await drainQueue(c, 'growth', g.handlers, { log: quiet }), 1);
  assert.equal(db.tables.agent_tasks[0].status, 'done');
  assert.ok(db.tables.agent_events.some((e) => e.type === 'dm_lead' && /pricing/.test(e.summary)));
  assert.match(briefMarkdown({ topic: 'T', angle: 'A', link: 'https://x' }), /publish: review/);
});

test('queue: unknown task kinds fail, handler errors are retried later', async () => {
  const db = fakeDb();
  const c = core(db);
  await c.sendTask('ops', 'growth', 'nope');
  await c.sendTask('ops', 'growth', 'boom');
  await drainQueue(c, 'growth', { boom: async () => { throw new Error('x'); } }, { log: quiet });
  const [nope, boom] = db.tables.agent_tasks;
  assert.equal(nope.status, 'failed');
  assert.equal(boom.status, 'queued');
  assert.ok(boom.run_after > new Date().toISOString());
});

test('tracker summary: overdue invoices and receivables', () => {
  const today = new Date('2026-12-07T10:00:00Z');
  const data = {
    clients: [{ id: 'c1', name: 'Acme' }],
    projects: [{ id: 'p', name: 'Site', clientId: 'c1', status: 'Active' }],
    invoices: [
      { id: 'i1', number: 'INV-1', clientId: 'c1', dueDate: '2026-11-01', status: 'sent', currency: 'USD', items: [{ qty: 1, rate: 1000 }] },
      { id: 'i2', number: 'INV-2', clientId: 'c1', dueDate: '2027-01-01', status: 'sent', currency: 'USD', items: [{ qty: 2, rate: 100 }] },
    ],
    payments: [{ invoiceId: 'i1', amount: 400 }],
    leads: [{ stage: 'proposal' }, { stage: 'proposal' }],
  };
  const s = summarizeTracker(data, ['2026-12-05T00:00:00Z', '2026-11-01T00:00:00Z'], today);
  assert.equal(s.overdue.length, 1);
  assert.equal(s.overdue[0].balance, 600);
  assert.equal(s.receivable.USD, 800);
  assert.deepEqual(s.leads, { proposal: 2 });
  assert.equal(s.journeyEmails7d, 1);
});

test('ops weekly report: facts from data, AI only adds focus, works when AI is down', async () => {
  const db = fakeDb({
    enquiries: [{ id: 'e', created_at: new Date().toISOString() }],
    shop_sales: [{ event: 'sale', price_cents: 200, currency: 'usd', is_test: false, received_at: new Date().toISOString() }, { event: 'sale', price_cents: 900, currency: 'usd', is_test: true, received_at: new Date().toISOString() }],
  });
  const c = core(db);
  const llm = { model: 'x', calls: 0, complete: async () => { throw new Error('Ollama is not running'); } };
  const ops = opsAgent({ db, c, llm, tracker: { enabled: false }, mimi: { enabled: false }, cfg, log: quiet });
  await ops.weeklyReport();
  const [r] = db.tables.agent_reports;
  assert.match(r.body_md, /Shop sales: 1 \(USD 2 before Gumroad fees\)/);
  assert.match(r.body_md, /AI summary was skipped/);
  assert.equal(r.metrics.enquiries, 1);
});

test('schedule: interval and daily slots', () => {
  const at = (s) => new Date(s);
  assert.equal(isDue({ every: 15 }, null), true);
  assert.equal(isDue({ every: 15 }, at('2026-12-07T10:00:00'), at('2026-12-07T10:10:00')), false);
  assert.equal(isDue({ every: 15 }, at('2026-12-07T10:00:00'), at('2026-12-07T10:15:00')), true);
  const daily = { at: '09:00' };
  assert.equal(isDue(daily, null, at('2026-12-07T08:59:00')), false);
  assert.equal(isDue(daily, at('2026-12-06T09:01:00'), at('2026-12-07T13:00:00')), true);
  assert.equal(isDue(daily, at('2026-12-07T09:01:00'), at('2026-12-07T13:00:00')), false);
  assert.equal(isDue({ at: '08:30', days: [1] }, null, at('2026-12-08T09:00:00')), false); // Tuesday
  assert.equal(isDue({ at: '08:30', days: [1] }, null, at('2026-12-07T09:00:00')), true); // Monday
  assert.equal(isoWeek(new Date('2026-12-07T12:00:00')), '2026-W50');
});

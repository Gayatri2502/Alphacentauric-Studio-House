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
import { parseRobots, robotsAllows, findPhone, socialLinks, validateResearch, htmlToPage, pageReader, searxng } from '../src/research.mjs';
import { HANDOFFS, personaPrompt, scorecard, scorecardMarkdown, withPersona } from '../src/team.mjs';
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
    'https://brightsmile.com': { title: 'Bright Smile Dental', content: 'Five locations. ', links: ['https://brightsmile.com/contact-us', 'https://www.instagram.com/brightsmile', 'https://facebook.com/sharer/x'] },
    'https://brightsmile.com/contact-us': { content: 'Email info@brightsmile.com or dr.lee@brightsmile.com. Call (512) 555-0142.' },
    'https://blockedbyrobots.com': { title: 'Nope', content: 'info@blockedbyrobots.com' },
    'https://solodentist.com': { title: 'Dr Solo', content: 'hello@solodentist.com' },
    'https://optedout.com': { title: 'Opted', content: 'info@optedout.com' },
  }, [
    { url: 'https://www.linkedin.com/company/x' },
    { url: 'https://brightsmile.com/' },
    { url: 'https://solodentist.com' },
    { url: 'https://optedout.com' },
    { url: 'https://blockedbyrobots.com' },
  ]);
  const research = (company, soleTrader) => ({
    company, is_business: true, is_sole_trader: soleTrader, category: 'Dental clinic group', industry: 'dental',
    city: 'Austin', region: 'Texas', country: 'United States',
    problems: ['Booking only by phone'], potential_services: ['booking_system', 'ai_agent'],
    summary: 'Five clinics, phone booking only', breakdown: { fit: 22, budget: 20, need: 20, reachability: 18 }, priority: 'hot',
  });
  const llm = fakeLlm({
    'You qualify B2B prospects': ([, u]) => (u.content.includes('Dr Solo') ? research('Dr Solo', true) : research('Bright Smile Dental', false)),
  });
  const robots = { allowed: async (url) => !url.includes('blockedbyrobots.com') };
  const g = growthAgent({ db, c, llm, web, robots, cfg, log: quiet });
  const res = await g.findProspects();
  assert.equal(res.found, 1);
  assert.equal(res.blocked, 1);
  const [p] = db.tables.prospects;
  assert.equal(p.domain, 'brightsmile.com');
  assert.equal(p.contact_email, 'info@brightsmile.com');
  assert.equal(p.fit_score, 80);
  assert.equal(p.city, 'Austin');
  assert.equal(p.phone, '(512) 555-0142');
  assert.deepEqual(p.socials, { instagram: 'https://instagram.com/brightsmile' });
  assert.deepEqual(p.problems, ['Booking only by phone']);
  assert.equal(db.tables.prospect_pages.length, 2);
  assert.ok(db.tables.prospect_pages.every((pg) => pg.prospect_id === p.id && pg.content_hash));
  const score = db.tables.lead_scores.find((s) => s.prospect_id === p.id);
  assert.equal(score.fit_score, 80);
  assert.equal(score.priority, 'hot');
  assert.equal(p.contact_source, 'https://brightsmile.com/contact-us');
});

test('research: robots.txt rules, phone and social extraction, schema', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /private\nAllow: /private/ok\n\nUser-agent: badbot\nDisallow: /');
  assert.equal(robotsAllows(rules, '/'), true);
  assert.equal(robotsAllows(rules, '/private/x'), false);
  assert.equal(robotsAllows(rules, '/private/ok'), true);
  assert.equal(robotsAllows(parseRobots('User-agent: AlphacentauricResearchBot\nDisallow: /'), '/a'), false);
  assert.equal(robotsAllows(parseRobots('User-agent: *\nDisallow:'), '/a'), true);
  assert.equal(findPhone('Call +44 20 7946 0958 today'), '+44 20 7946 0958');
  assert.equal(findPhone('no phone here 2024'), null);
  assert.deepEqual(socialLinks(['https://x.com/acme', 'https://twitter.com/intent/tweet']), { x: 'https://x.com/acme' });
  assert.match(validateResearch({ company: 'A', is_business: true, is_sole_trader: false, problems: [], potential_services: ['spaceships'], summary: 's', breakdown: { fit: 1, budget: 1, need: 1, reachability: 1 }, priority: 'hot' }), /potential_services/);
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

test('team: persona and taught notes go in front of every AI call', async () => {
  const seen = [];
  const base = {
    model: 'm', calls: 0,
    async complete(messages) { seen.push(messages[0].content); return 'ok'; },
    async json(system) { seen.push(system); return { ok: true }; },
  };
  let loads = 0;
  const llm = withPersona(base, 'growth', async () => { loads += 1; return ['Prefer dental groups with 3+ clinics']; });
  await llm.json('Score this lead.', 'u', null);
  await llm.complete([{ role: 'system', content: 'Summarise.' }, { role: 'user', content: 'x' }]);
  await llm.complete([{ role: 'user', content: 'no system' }]);
  assert.match(seen[0], /^You are Momo, Head of Growth/);
  assert.match(seen[0], /Prefer dental groups with 3\+ clinics/);
  assert.match(seen[0], /Score this lead\.$/);
  assert.match(seen[1], /Momo[\s\S]*Summarise\.$/);
  assert.match(seen[2], /^You are Momo/);
  assert.equal(loads, 1); // playbook cached between calls
  assert.match(personaPrompt('ops'), /You are Toto, Head of Operations/);
  assert.doesNotMatch(personaPrompt('ops'), /Notes the owner taught you/);
  // Every hand-off kind has a handler on the receiving side.
  const db = fakeDb();
  const c = core(db);
  const receivers = {
    growth: growthAgent({ db, c, llm: fakeLlm({}), web: { enabled: false }, cfg, log: quiet }).handlers,
    ops: opsAgent({ db, c, llm: fakeLlm({}), tracker: { enabled: false }, mimi: { enabled: false }, cfg, log: quiet }).handlers,
    mimi: mimiBridge({ c, mimi: { enabled: false }, cfg, log: quiet }).handlers,
  };
  for (const h of HANDOFFS) assert.equal(typeof receivers[h.to][h.kind], 'function', `${h.to} handles ${h.kind}`);
});

test('hand-off: a hot lead makes Momo ask Toto to check it in 24 hours', async () => {
  const id = '11111111-2222-4333-8444-555555555555';
  const db = fakeDb({ enquiries: [{ id, created_at: new Date().toISOString(), company: 'Acme', country: 'US', service: 'ai-agents', budget: '8k+', timeline: 'asap', message: 'Need it', status: 'new' }] });
  const c = core(db);
  const g = growthAgent({ db, c, llm: fakeLlm({ 'Score how good': () => ({ fit_score: 90, priority: 'hot', summary: 'Ready to buy' }) }), web: { enabled: false }, cfg, log: quiet });
  await g.qualifyEnquiries();
  const [task] = db.tables.agent_tasks;
  assert.equal(task.to_agent, 'ops');
  assert.equal(task.kind, 'hot_lead_watch');
  assert.ok(task.run_after > new Date(Date.now() + 23 * 3600_000).toISOString());
  const ops = opsAgent({ db, c, llm: fakeLlm({}), tracker: { enabled: false }, mimi: { enabled: false }, cfg, log: quiet });
  assert.equal(await drainQueue(c, 'ops', ops.handlers, { log: quiet }), 0); // not due yet
  task.run_after = new Date(Date.now() - 1000).toISOString();
  assert.equal(await drainQueue(c, 'ops', ops.handlers, { log: quiet }), 1);
  assert.ok(db.tables.agent_events.some((e) => e.agent === 'ops' && e.type === 'alert' && /Acme has waited 24 hours/.test(e.summary)));
  // Answered leads raise nothing.
  db.tables.enquiries[0].status = 'contacted';
  assert.deepEqual(await ops.handlers.hot_lead_watch({ payload: { enquiryId: id } }), { answered: true, status: 'contacted' });
});

test('scorecard: KPIs are scored against targets and shown in the weekly report', async () => {
  const now = new Date().toISOString();
  const db = fakeDb({
    enquiries: [{ id: 'e1', created_at: now }, { id: 'e2', created_at: now }],
    lead_scores: [{ enquiry_id: 'e1', scored_at: now, priority: 'warm' }],
    agent_runs: [{ agent: 'ops', job: 'daily', ok: true, started_at: now }, { agent: 'growth', job: 'qualify', ok: false, started_at: now }],
    approvals: [
      { kind: 'outreach_email', status: 'sent', decided_at: now },
      { kind: 'outreach_email', status: 'rejected', decided_at: now },
    ],
  });
  const c = core(db);
  const ops = opsAgent({ db, c, llm: { model: 'x', calls: 0, complete: async () => '- Momo is behind on scoring.' }, tracker: { enabled: false }, mimi: { enabled: false }, cfg, log: quiet });
  await ops.weeklyReport();
  const [r] = db.tables.agent_reports;
  const kpi = (key) => r.metrics.scorecard.find((k) => k.key === key);
  assert.equal(kpi('enquiries_scored').actual, 50);
  assert.equal(kpi('enquiries_scored').status, 'behind');
  assert.equal(kpi('draft_acceptance').actual, 50);
  assert.equal(kpi('daily_checks').actual, 1);
  assert.equal(kpi('review_backlog').status, 'n/a'); // Mimi not connected
  assert.match(r.body_md, /Team scorecard/);
  assert.match(r.body_md, /\*\*Momo, Head of Growth\*\*/);
  assert.match(r.body_md, /✗ Website enquiries scored: 50% \(target ≥100%\)/);
  const rows = scorecard({ ...r.metrics, agentRunsTotal: 100, agentRunsFailed: 2 }, cfg);
  assert.equal(rows.find((k) => k.key === 'job_failures').status, 'on track');
  assert.match(scorecardMarkdown(rows), /Toto, Head of Operations/);
});

test('team: the workspace HQ (src/lib/agents.js) matches the agents\' own definition', async () => {
  const { TEAM: SHOWN, HANDOFFS: SHOWN_HANDOFFS } = await import('../../src/lib/agents.js');
  const { TEAM, KPIS, HANDOFFS: REAL } = await import('../src/team.mjs');
  for (const id of Object.keys(TEAM)) {
    assert.equal(SHOWN[id].name, TEAM[id].name);
    assert.equal(SHOWN[id].title, TEAM[id].title);
    assert.deepEqual(SHOWN[id].kpis.map(([label]) => label), KPIS.filter((k) => k.agent === id).map((k) => k.label));
    assert.equal(SHOWN[id].owns.length, TEAM[id].owns.length);
  }
  assert.deepEqual(SHOWN_HANDOFFS.map((h) => `${h.from}>${h.to}`), REAL.map((h) => `${h.from}>${h.to}`));
});

test('hand-off: won prospect -> Toto plans the project, waits for your approval, then completes', async () => {
  const pid = '11111111-1111-4111-8111-111111111111';
  const db = fakeDb({
    prospects: [{ id: pid, company: 'Bright Smile', domain: 'brightsmile.com', website: 'https://brightsmile.com', contact_email: 'info@brightsmile.com', status: 'won', problems: ['Phone-only booking'], potential_services: ['booking_system'] }],
    agent_tasks: [{ id: 't1', from_agent: 'growth', to_agent: 'ops', kind: 'onboard_client', payload: { prospectId: pid }, status: 'queued', attempts: 0, run_after: new Date(Date.now() - 1000).toISOString() }],
  });
  const c = core(db);
  const llm = fakeLlm({ 'planning a client project': () => ({ phases: [{ name: 'Discovery', weeks: 1, tasks: ['Kick-off call'], deliverable: 'Scope doc' }, { name: 'Build', weeks: 4, tasks: ['Booking flow'], deliverable: 'Working booking system' }], checklist: ['Logo', 'Calendar access'], risks: [] }) });
  const ops = opsAgent({ db, c, llm, tracker: { enabled: false }, mimi: { enabled: false }, cfg, log: quiet });
  await drainQueue(c, 'ops', ops.handlers, { log: quiet });
  const task = db.tables.agent_tasks[0];
  assert.equal(task.status, 'awaiting_approval');
  const [a] = db.tables.approvals;
  assert.equal(a.kind, 'onboarding');
  assert.equal(task.approval_id, a.id);
  assert.equal(a.payload.leadId, pid);
  assert.match(a.body, /Discovery \(1 wk\)/);
  assert.equal(db.tables.agent_memory.find((m) => m.key === `project:${pid}`).value.phases.length, 2);
  assert.equal(await c.settleAwaiting(), 0); // still pending
  a.status = 'sent';
  assert.equal(await c.settleAwaiting(), 1);
  assert.equal(task.status, 'done');
  assert.ok(db.tables.agent_events.some((e) => e.type === 'task_done'));
});

test('growth: "request changes" drafts are rewritten and go back to pending', async () => {
  const db = fakeDb({ approvals: [{ id: 'a1', agent: 'growth', kind: 'outreach_email', title: 'Intro', subject: 'Old', body: 'Old body', status: 'changes_requested', decided_note: 'Shorter, mention booking' }] });
  const c = core(db);
  const llm = fakeLlm({ 'You revise a B2B email draft': () => goodDraft });
  const g = growthAgent({ db, c, llm, web: { enabled: false }, robots: { allowed: async () => true }, cfg, log: quiet });
  assert.deepEqual(await g.reviseDrafts(), { revised: 1 });
  const a = db.tables.approvals[0];
  assert.equal(a.status, 'pending');
  assert.equal(a.subject, goodDraft.subject);
  assert.match(a.body, /1 Example Street/);
});

test('growth: follow-ups at day 4, never more than 2, never to opted-out', async () => {
  const sentAt = new Date(Date.now() - 5 * 86400_000).toISOString();
  const db = fakeDb({
    prospects: [
      { id: 'p1', company: 'Quiet Co', contact_email: 'info@quiet.com', status: 'contacted' },
      { id: 'p2', company: 'Gone Co', contact_email: 'info@gone.com', status: 'contacted' },
    ],
    approvals: [
      { id: 'a1', kind: 'outreach_email', ref_id: 'p1', status: 'sent', executed_at: sentAt, subject: 'Hi' },
      { id: 'a2', kind: 'outreach_email', ref_id: 'p2', status: 'sent', executed_at: sentAt, subject: 'Hi' },
    ],
    suppression_list: [{ value: 'gone.com' }],
  });
  const c = core(db);
  const llm = fakeLlm({ 'polite follow-up': () => ({ subject: 'Quick follow-up', body: 'Just checking in with one idea.' }) });
  const g = growthAgent({ db, c, llm, web: { enabled: false }, robots: { allowed: async () => true }, cfg, log: quiet });
  assert.deepEqual(await g.draftFollowUps(), { drafted: 1 });
  assert.deepEqual(await g.draftFollowUps(), { drafted: 0 }); // dedupe
  const f = db.tables.approvals.find((x) => x.kind === 'follow_up');
  assert.equal(f.to_email, 'info@quiet.com');
});

test('ops: daily and monthly reports are saved; monthly only once a month', async () => {
  const db = fakeDb();
  const c = core(db);
  const llm = fakeLlm({ 'Using only the numbers': () => '- All quiet.' });
  const ops = opsAgent({ db, c, llm, tracker: { enabled: false }, mimi: { enabled: false }, cfg, log: quiet });
  await ops.dailyReport();
  const now = new Date('2026-12-01T09:00:00');
  await ops.monthlyReport({ now });
  assert.deepEqual(await ops.monthlyReport({ now }), { skipped: 'already written this month' });
  const periods = db.tables.agent_reports.map((r) => r.period).sort();
  assert.deepEqual(periods, ['daily', 'monthly']);
  assert.match(db.tables.agent_reports.find((r) => r.period === 'monthly').title, /November 2026/);
});

test('research: direct page reader turns HTML into text, title and links', async () => {
  const html = `<html><head><title>Bright Smile &amp; Co</title><style>.x{}</style><script>var a=1</script></head>
<body><h1>Book&nbsp;now</h1><p>Call (512) 555-0142</p><a href="/contact-us">Contact</a>
<a href="mailto:info@brightsmile.com">Email us</a><a href="https://instagram.com/brightsmile">IG</a></body></html>`;
  const page = htmlToPage(html, 'https://brightsmile.com/');
  assert.equal(page.title, 'Bright Smile & Co');
  assert.ok(page.content.includes('Book now'));
  assert.ok(page.content.includes('info@brightsmile.com'));
  assert.ok(!page.content.includes('var a'));
  assert.ok(page.links.includes('https://brightsmile.com/contact-us'));
  assert.ok(page.links.includes('https://instagram.com/brightsmile'));
  const reader = pageReader({ fetchImpl: async () => new Response(html, { headers: { 'content-type': 'text/html' } }) });
  assert.equal((await reader.fetchPage('https://brightsmile.com/')).title, 'Bright Smile & Co');
  const pdf = pageReader({ fetchImpl: async () => new Response('x', { headers: { 'content-type': 'application/pdf' } }) });
  await assert.rejects(pdf.fetchPage('https://x.com/a.pdf'), /not an HTML page/);
});

test('growth: SearXNG + direct reader find prospects without any Ollama key', async () => {
  const db = fakeDb();
  const c = core(db);
  const site = `<title>Bright Smile Dental</title><p>Five clinics. info@brightsmile.com</p><a href="/contact-us">Contact</a>`;
  const reader = pageReader({ fetchImpl: async (url) => new Response(site, { headers: { 'content-type': 'text/html' } }) });
  const searx = searxng({ baseUrl: 'http://searx.local', fetchImpl: async () => Response.json({ results: [{ url: 'https://brightsmile.com/', title: 'Bright Smile', content: '' }] }) });
  const web = { enabled: false, search: async () => { throw new Error('should not be called'); }, fetchPage: async () => { throw new Error('should not be called'); } };
  const llm = fakeLlm({
    'You qualify B2B prospects': () => ({
      company: 'Bright Smile Dental', is_business: true, is_sole_trader: false, category: 'Dental', industry: 'dental',
      city: 'Austin', region: 'Texas', country: 'United States', problems: ['Booking only by phone'], potential_services: ['booking_system'],
      summary: 'Five clinics', breakdown: { fit: 20, budget: 20, need: 20, reachability: 20 }, priority: 'warm',
    }),
  });
  const g = growthAgent({ db, c, llm, web, searx, reader, robots: { allowed: async () => true }, cfg, log: quiet });
  const res = await g.findProspects();
  assert.equal(res.found, 1);
  assert.equal(db.tables.prospects[0].contact_email, 'info@brightsmile.com');
  assert.ok(db.tables.prospect_pages.every((pg) => pg.fetched_with === 'fetch'));
});

#!/usr/bin/env node
// Entry point.
//   node src/run.mjs            run forever, following src/schedule.mjs
//   node src/run.mjs once <job> run one job now (e.g. growth.qualify, ops.weekly)
//   node src/run.mjs check      check settings and connections, change nothing
//   node src/run.mjs team       print who does what (roles, KPIs, hand-offs)
import fs from 'node:fs';
import path from 'node:path';
import { AGENTS_DIR, loadEnvFile, problems, readConfig } from './config.mjs';
import { chatModel, mimiGateway, supabase, webTools } from './clients.mjs';
import { core, drainQueue } from './core.mjs';
import { growthAgent } from './growth.mjs';
import { robotsChecker, searxng, pageReader } from './research.mjs';
import { opsAgent } from './ops.mjs';
import { mimiBridge } from './mimi.mjs';
import { trackerReader } from './tracker.mjs';
import { SCHEDULE, isDue } from './schedule.mjs';
import { HANDOFFS, KPIS, TEAM, withPersona } from './team.mjs';

const STATE_FILE = path.join(AGENTS_DIR, '.state.json');

export function buildTeam(cfg, log = console) {
  const db = supabase({ url: cfg.supabaseUrl, key: cfg.supabaseKey });
  const c = core(db);
  const llm = chatModel(cfg.llm);
  const web = webTools({ apiKey: cfg.ollamaApiKey });
  const mimi = mimiGateway(cfg.mimi);
  const tracker = trackerReader(cfg.tracker);
  // Each agent's AI calls start with its persona and the notes you taught it in HQ.
  const playbook = (agent) => () => c.recall(agent, 'playbook', []);
  const momoLlm = withPersona(llm, 'growth', playbook('growth'));
  const totoLlm = withPersona(llm, 'ops', playbook('ops'));
  const searx = searxng({ baseUrl: cfg.searxngUrl });
  const growth = growthAgent({ db, c, llm: momoLlm, web, searx, reader: pageReader(), robots: robotsChecker(), cfg, log });
  const ops = opsAgent({ db, c, llm: totoLlm, tracker, mimi, cfg, log });
  const bridge = mimiBridge({ c, mimi, cfg, log });

  const jobs = {
    queue: async () => ({
      growth: await drainQueue(c, 'growth', growth.handlers, { log }),
      mimi: await drainQueue(c, 'mimi', bridge.handlers, { log }),
      ops: await drainQueue(c, 'ops', ops.handlers, { log }),
      settled: await c.settleAwaiting(),
    }),
    'mimi.sync': () => c.run('mimi', 'sync', null, bridge.sync),
    'growth.qualify': () => c.run('growth', 'qualify', momoLlm, growth.qualifyEnquiries),
    'growth.prospect': () => c.run('growth', 'prospect', momoLlm, growth.findProspects),
    'growth.drafts': () => c.run('growth', 'drafts', momoLlm, growth.draftOutreach),
    'growth.revise': () => c.run('growth', 'revise', momoLlm, growth.reviseDrafts),
    'growth.followUps': () => c.run('growth', 'follow_ups', momoLlm, growth.draftFollowUps),
    'ops.dailyReport': () => c.run('ops', 'daily_report', totoLlm, ops.dailyReport),
    'ops.monthly': () => c.run('ops', 'monthly', totoLlm, () => ops.monthlyReport()),
    'growth.suggestPost': () => c.run('growth', 'suggest_post', momoLlm, growth.suggestPost),
    'ops.daily': () => c.run('ops', 'daily', totoLlm, ops.dailyCheck),
    'ops.weekly': () => c.run('ops', 'weekly', totoLlm, ops.weeklyReport),
  };
  return { db, llm, web, searx, mimi, tracker, jobs };
}

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch { return {}; }
}
function writeState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

async function check(cfg, team) {
  const out = [];
  const ok = (name, fn) => fn().then((d) => out.push(`OK    ${name}${d ? ` (${d})` : ''}`), (e) => out.push(`FAIL  ${name}: ${e.message}`));
  for (const p of problems(cfg)) out.push(`FAIL  settings: ${p}`);
  await ok('Supabase tables', async () => { await team.db.select('agent_tasks', { select: 'id', limit: '1' }); return 'agent tables found'; });
  await ok(`AI model ${cfg.llm.model} at ${cfg.llm.baseUrl}`, async () => { const t = await team.llm.complete([{ role: 'user', content: 'Reply with the word ready.' }], { maxTokens: 10 }); return `replied "${t.slice(0, 20)}"`; });
  if (team.searx.enabled) await ok(`SearXNG search at ${cfg.searxngUrl}`, async () => `${(await team.searx.search('dental clinic Austin Texas', 5)).length} result(s)`);
  else if (team.web.enabled) await ok('Ollama web search', async () => `${(await team.web.search('Alphacentauric Studio', 1)).length} result(s)`);
  else out.push('SKIP  Prospect search: set SEARXNG_URL (free) or OLLAMA_API_KEY');
  if (team.mimi.enabled) await ok('Mimi gateway', async () => `${(await team.mimi.posts()).length} post(s)`);
  else out.push('SKIP  Mimi gateway: MIMI_GATEWAY_KEY not set');
  if (team.tracker.enabled) await ok('Tracker (Firestore, read-only)', async () => { const { data } = await team.tracker.load(); return data ? `${(data.invoices ?? []).length} invoice(s)` : 'workspace not found'; });
  else out.push('SKIP  Tracker: FIREBASE_SERVICE_ACCOUNT_FILE / TRACKER_UID not set (optional)');
  if (!cfg.sender.postalAddress) out.push('WARN  SENDER_POSTAL_ADDRESS not set: outreach drafts are switched off until it is.');
  console.log(out.join('\n'));
  return out.some((l) => l.startsWith('FAIL')) ? 1 : 0;
}

function teamSummary() {
  const out = [];
  for (const p of Object.values(TEAM)) {
    out.push(`${p.name}, ${p.title} (${p.animal})`, `  Mission: ${p.mission}`, '  Owns:', ...p.owns.map((x) => `    - ${x}`), '  Never:', ...p.never.map((x) => `    - ${x}`));
    out.push('  KPIs:', ...KPIS.filter((k) => k.agent === p.id).map((k) => `    - ${k.label}`), '');
  }
  out.push('Hand-offs:', ...HANDOFFS.map((h) => `  ${TEAM[h.from].name} -> ${TEAM[h.to].name} (${h.kind}): ${h.when} ${h.then}`));
  return out.join('\n');
}

async function loop(team, log = console) {
  log.log(`[agents] ${Object.values(TEAM).map((p) => `${p.name} (${p.title})`).join(', ')} started, ${SCHEDULE.length} jobs, time zone ${process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone}`);
  let stopping = false;
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopping = true; log.log('[agents] stopping after the current job'); });
  while (!stopping) {
    const state = readState();
    for (const job of SCHEDULE) {
      if (stopping) break;
      if (!isDue(job, state[job.name])) continue;
      state[job.name] = new Date().toISOString();
      writeState(state); // mark first, so a crash doesn't make it repeat in a loop
      try {
        const res = await team.jobs[job.name]();
        if (job.name !== 'queue' || Object.values(res).some(Boolean)) log.log(`[agents] ${job.name}: ${JSON.stringify(res)}`);
      } catch (err) {
        log.error(`[agents] ${job.name} failed: ${err.message}`);
      }
    }
    for (let i = 0; i < 30 && !stopping; i += 1) await new Promise((r) => setTimeout(r, 1000));
  }
}

async function main() {
  loadEnvFile();
  const cfg = readConfig();
  const team = buildTeam(cfg);
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'check') process.exit(await check(cfg, team));
  if (cmd === 'team') { console.log(teamSummary()); return; }
  const bad = problems(cfg);
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  if (cmd === 'once') {
    if (!team.jobs[arg]) { console.error(`Unknown job "${arg}". Jobs: ${Object.keys(team.jobs).join(', ')}`); process.exit(2); }
    console.log(JSON.stringify(await team.jobs[arg](), null, 2));
    return;
  }
  await loop(team);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error(err); process.exit(1); });
}

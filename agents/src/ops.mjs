// Operations agent: watches the client journey, invoices and projects, nudges the owner
// about stale work, and writes the Monday report. It never emails clients: the
// tracker's client-journey automation owns client emails (invoice reminders included).
import { summarizeTracker } from './tracker.mjs';
import { canDraftOutreach } from './compliance.mjs';
import { scorecard, scorecardMarkdown } from './team.mjs';

const AGENT = 'ops';
const DAY = 86400_000;

const money = (n, cur) => `${cur} ${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

export function opsAgent({ db, c, llm, tracker, mimi, cfg, log = console }) {
  async function trackerSummary() {
    if (!tracker.enabled) return null;
    try {
      const { data, sentTimes } = await tracker.load();
      return summarizeTracker(data, sentTimes);
    } catch (err) {
      log.warn?.(`[ops] tracker read failed: ${err.message}`);
      await c.event(AGENT, 'tracker_unreachable', `Could not read the tracker: ${err.message}`.slice(0, 500));
      return null;
    }
  }

  // Daily: alert on overdue invoices, stale approvals and unanswered hot leads.
  async function dailyCheck() {
    const alerts = [];
    const t = await trackerSummary();
    if (t) {
      for (const inv of t.overdue) {
        alerts.push(`Invoice ${inv.number ?? ''} for ${inv.client} is ${inv.daysOverdue} days overdue (${money(inv.balance, inv.currency)} unpaid).`);
      }
    }
    const stale = await db.select('approvals', { select: 'id,title,created_at', status: 'eq.pending', created_at: `lt.${new Date(Date.now() - 3 * DAY).toISOString()}`, limit: '20' });
    if (stale?.length) alerts.push(`${stale.length} draft(s) have waited more than 3 days for your approval in HQ.`);
    const hot = await db.select('lead_scores', { select: 'enquiry_id,summary,scored_at', priority: 'eq.hot', scored_at: `gte.${new Date(Date.now() - 7 * DAY).toISOString()}` });
    if (hot?.length) {
      const ids = hot.map((h) => h.enquiry_id).join(',');
      const still = await db.select('enquiries', { select: 'id,company,country', id: `in.(${ids})`, status: 'eq.new' });
      for (const e of still ?? []) alerts.push(`Hot lead from ${e.company || e.country} is still marked "new". Reply soon.`);
    }
    for (const a of alerts) await c.event(AGENT, 'alert', a);
    await c.remember(AGENT, 'last_daily', { at: new Date().toISOString(), alerts });
    return { alerts: alerts.length };
  }

  async function collectMetrics(since) {
    const iso = since.toISOString();
    const count = async (table, query) => (await db.select(table, { select: 'id', ...query, limit: '1000' }))?.length ?? 0;
    const sales = await db.select('shop_sales', { select: 'event,price_cents,currency,product_name,is_test', received_at: `gte.${iso}`, limit: '1000' });
    const realSales = (sales ?? []).filter((s) => s.event === 'sale' && !s.is_test);
    const revenue = {};
    for (const s of realSales) revenue[s.currency ?? 'usd'] = (revenue[s.currency ?? 'usd'] ?? 0) + (s.price_cents ?? 0) / 100;
    const scores = await db.select('lead_scores', { select: 'priority', scored_at: `gte.${iso}` });
    const byPriority = {};
    for (const s of scores ?? []) byPriority[s.priority] = (byPriority[s.priority] ?? 0) + 1;
    const runs = await db.select('agent_runs', { select: 'agent,job,ok', started_at: `gte.${iso}`, limit: '2000' });
    let mimiStats = null;
    if (mimi.enabled) {
      try {
        const posts = await mimi.posts();
        const byStatus = {};
        for (const p of posts) byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
        const handoffs = await mimi.handoffs();
        mimiStats = { byStatus, waitingForReview: byStatus.drafted ?? 0, dmHandoffs: handoffs.length };
      } catch (err) {
        mimiStats = { error: `Mimi not reachable: ${err.message}`.slice(0, 200) };
      }
    }
    const enquiryRows = await db.select('enquiries', { select: 'id', created_at: `gte.${iso}`, limit: '1000' });
    const enquiryIds = (enquiryRows ?? []).map((e) => e.id);
    const enquiriesScored = enquiryIds.length
      ? (await db.select('lead_scores', { select: 'enquiry_id', enquiry_id: `in.(${enquiryIds.join(',')})` }))?.length ?? 0
      : 0;
    return {
      enquiries: enquiryIds.length,
      enquiriesScored,
      leadPriorities: byPriority,
      prospectsFound: await count('prospects', { created_at: `gte.${iso}` }),
      outreachDrafted: await count('approvals', { kind: 'eq.outreach_email', created_at: `gte.${iso}` }),
      outreachSent: await count('approvals', { kind: 'eq.outreach_email', status: 'eq.sent', decided_at: `gte.${iso}` }),
      outreachRejected: await count('approvals', { kind: 'eq.outreach_email', status: 'eq.rejected', decided_at: `gte.${iso}` }),
      outreachBlocked: Boolean(canDraftOutreach(cfg.sender)),
      postIdeas: await count('agent_tasks', { from_agent: 'eq.growth', kind: 'eq.post_idea', created_at: `gte.${iso}` }),
      approvalsPending: await count('approvals', { status: 'eq.pending' }),
      approvalsStale: await count('approvals', { status: 'eq.pending', created_at: `lt.${new Date(since.getTime() + 4 * DAY).toISOString()}` }),
      opsDailyOk: (runs ?? []).filter((r) => r.agent === 'ops' && r.job === 'daily' && r.ok === true).length,
      shopSales: realSales.length,
      shopRevenue: revenue,
      refunds: (sales ?? []).filter((s) => s.event === 'refund').length,
      agentRunsFailed: (runs ?? []).filter((r) => r.ok === false).length,
      agentRunsTotal: runs?.length ?? 0,
      mimi: mimiStats,
      tracker: await trackerSummary(),
    };
  }

  // Facts first, written by code; the AI only adds a short "what to focus on" section.
  function factsMarkdown(m) {
    const lines = [
      '## Numbers for the last 7 days',
      `- Website enquiries: ${m.enquiries} (${Object.entries(m.leadPriorities).map(([k, v]) => `${v} ${k}`).join(', ') || 'none scored'})`,
      `- Prospects found: ${m.prospectsFound}; intro emails drafted: ${m.outreachDrafted}; sent by you: ${m.outreachSent}`,
      `- Drafts waiting for your approval now: ${m.approvalsPending}`,
      `- Shop sales: ${m.shopSales}${Object.keys(m.shopRevenue).length ? ` (${Object.entries(m.shopRevenue).map(([c, v]) => money(v, c.toUpperCase())).join(', ')} before Gumroad fees)` : ''}; refunds: ${m.refunds}`,
    ];
    if (m.mimi) {
      lines.push(m.mimi.error ? `- Mimi (social): ${m.mimi.error}` : `- Mimi (social): ${m.mimi.waitingForReview} post(s) waiting for review, ${m.mimi.byStatus.published ?? 0} published in total, ${m.mimi.dmHandoffs} DM(s) need you`);
    } else lines.push('- Mimi (social): not connected (MIMI_GATEWAY_KEY not set)');
    if (m.tracker) {
      const recv = Object.entries(m.tracker.receivable).map(([c, v]) => money(v, c)).join(', ') || 'nothing';
      lines.push(`- Money owed to you: ${recv}; overdue invoices: ${m.tracker.overdue.length}`);
      lines.push(`- Projects: ${Object.entries(m.tracker.projects).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}`);
      lines.push(`- Client-journey emails sent: ${m.tracker.journeyEmails7d}`);
      for (const inv of m.tracker.overdue.slice(0, 10)) lines.push(`  - Overdue: ${inv.number ?? ''} ${inv.client}, ${money(inv.balance, inv.currency)}, ${inv.daysOverdue} days`);
    } else lines.push('- Tracker: not connected (see agents/README.md, optional)');
    lines.push(`- Agent jobs: ${m.agentRunsTotal} runs, ${m.agentRunsFailed} failed`);
    return lines.join('\n');
  }

  async function weeklyReport({ now = new Date() } = {}) {
    const since = new Date(now.getTime() - 7 * DAY);
    const metrics = await collectMetrics(since);
    metrics.scorecard = scorecard(metrics, cfg);
    const facts = `${factsMarkdown(metrics)}\n\n${scorecardMarkdown(metrics.scorecard)}`;
    let focus = '';
    try {
      focus = await llm.complete([
        { role: 'system', content: 'Using only the numbers and scorecard given, write 3 to 5 short bullet points: what went well, which agent is behind on which KPI and why it might be, and the top 3 things the owner should do this week. Plain English, no invented numbers.' },
        { role: 'user', content: facts },
      ], { maxTokens: 500 });
    } catch (err) {
      focus = `_The AI summary was skipped (${err.message.slice(0, 120)}). The numbers above are complete._`;
    }
    const weekStart = since.toISOString().slice(0, 10);
    const title = `Weekly report, week of ${weekStart}`;
    const body = `# ${title}\n\n${facts}\n\n## What to focus on\n${focus.trim()}\n\nOpen HQ: ${cfg.hqUrl}`;
    await db.upsert('agent_reports', [{ agent: AGENT, period: 'weekly', period_start: weekStart, title, body_md: body.slice(0, 30000), metrics }], 'agent,period,period_start');
    await c.event(AGENT, 'report_ready', title);
    if (cfg.report.resendKey && cfg.report.to && cfg.report.from) {
      // An email to the owner only (not a client), so it doesn't need approval.
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${cfg.report.resendKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: cfg.report.from, to: [cfg.report.to], subject: title, text: body }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) await c.event(AGENT, 'report_email_failed', `Report email failed (HTTP ${res.status}).`);
    }
    return { title };
  }

  // Messages from other agents.
  const handlers = {
    // From Momo, 24 hours after a hot enquiry was scored: is it answered yet?
    async hot_lead_watch(task) {
      const { enquiryId, company } = task.payload ?? {};
      if (!/^[0-9a-f-]{36}$/i.test(String(enquiryId ?? ''))) throw new Error('hot_lead_watch needs enquiryId');
      const rows = await db.select('enquiries', { select: 'id,status,company,country', id: `eq.${enquiryId}`, limit: '1' });
      const e = rows?.[0];
      if (!e) return { gone: true };
      if (e.status !== 'new') return { answered: true, status: e.status };
      await c.event(AGENT, 'alert', `Hot lead from ${e.company || company || e.country} has waited 24 hours with no reply. Answer it today.`.slice(0, 500), { ref_table: 'enquiries', ref_id: e.id });
      return { alerted: true };
    },
  };

  return { dailyCheck, weeklyReport, collectMetrics, factsMarkdown, handlers };
}

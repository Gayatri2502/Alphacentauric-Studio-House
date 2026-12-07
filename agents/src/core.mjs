// Shared plumbing every agent uses: event log, run log, approvals, memory, task queue.
import { isDuplicate } from './clients.mjs';

export function core(db) {
  const api = {
    async event(agent, type, summary, extra = {}) {
      await db.insert('agent_events', [{ agent, type, summary: String(summary).slice(0, 500), ...extra }]);
    },

    // Wraps one scheduled job: records start/finish, LLM calls and errors in agent_runs.
    async run(agent, job, llm, fn) {
      const before = llm?.calls ?? 0;
      const [row] = await db.insert('agent_runs', [{ agent, job, llm_model: llm?.model ?? null }]);
      try {
        const stats = (await fn()) ?? {};
        await db.update('agent_runs', { id: `eq.${row.id}` }, {
          finished_at: new Date().toISOString(), ok: true, llm_calls: (llm?.calls ?? 0) - before, stats,
        });
        return stats;
      } catch (err) {
        await db.update('agent_runs', { id: `eq.${row.id}` }, {
          finished_at: new Date().toISOString(), ok: false, llm_calls: (llm?.calls ?? 0) - before,
          error: String(err?.message ?? err).slice(0, 2000),
        }).catch(() => {});
        throw err;
      }
    },

    // Puts a draft in front of a human. Returns null if the same dedupe_key exists.
    async requestApproval(row) {
      try {
        const [created] = await db.insert('approvals', [row]);
        await api.event(row.agent, 'approval_requested', `Waiting for your approval: ${row.title}`, { ref_table: 'approvals', ref_id: created.id });
        return created;
      } catch (err) {
        if (isDuplicate(err)) return null;
        throw err;
      }
    },

    async remember(agent, key, value) {
      await db.upsert('agent_memory', [{ agent, key, value, updated_at: new Date().toISOString() }], 'agent,key');
    },
    async recall(agent, key, fallback = null) {
      const rows = await db.select('agent_memory', { agent: `eq.${agent}`, key: `eq.${key}`, limit: '1' });
      return rows?.[0]?.value ?? fallback;
    },

    // Inter-agent messaging: one agent queues a task for another.
    async sendTask(fromAgent, toAgent, kind, payload = {}, { dedupeKey, runAfter } = {}) {
      try {
        await db.insert('agent_tasks', [{
          from_agent: fromAgent, to_agent: toAgent, kind, payload,
          ...(dedupeKey ? { dedupe_key: dedupeKey } : {}),
          ...(runAfter ? { run_after: runAfter } : {}),
        }]);
        return true;
      } catch (err) {
        if (isDuplicate(err)) return false;
        throw err;
      }
    },
    async claimTask(agent) {
      const rows = await db.rpc('claim_agent_task', { p_agent: agent });
      return rows?.[0] ?? null;
    },
    async finishTask(id, { ok, result, error }) {
      await db.update('agent_tasks', { id: `eq.${id}` }, {
        status: ok ? 'done' : 'failed', finished_at: new Date().toISOString(),
        result: result ?? null, error: error ? String(error).slice(0, 2000) : null,
      });
    },
    // The handler produced something you must approve; the task waits for that decision.
    async parkTask(id, approvalId, result) {
      await db.update('agent_tasks', { id: `eq.${id}` }, { status: 'awaiting_approval', approval_id: approvalId, result: result ?? null });
    },
    // Closes tasks whose approval was decided in HQ (sent = done; rejected/failed/expired = failed).
    async settleAwaiting() {
      const waiting = await db.select('agent_tasks', { select: 'id,to_agent,kind,approval_id', status: 'eq.awaiting_approval', limit: '100' });
      let settled = 0;
      for (const t of waiting ?? []) {
        if (!t.approval_id) continue;
        const [a] = await db.select('approvals', { select: 'id,status,title', id: `eq.${t.approval_id}`, limit: '1' });
        const status = a?.status ?? 'expired';
        if (['pending', 'approved', 'changes_requested'].includes(status)) continue;
        const ok = status === 'sent';
        await db.update('agent_tasks', { id: `eq.${t.id}`, status: 'eq.awaiting_approval' }, {
          status: ok ? 'done' : 'failed', finished_at: new Date().toISOString(), ...(ok ? {} : { error: `Approval ${status}` }),
        });
        await api.event(t.to_agent, ok ? 'task_done' : 'task_failed', `${t.kind}: ${ok ? 'completed after your approval' : `closed, approval ${status}`}${a?.title ? ` (${a.title})` : ''}`.slice(0, 500), { ref_table: 'agent_tasks', ref_id: t.id });
        settled += 1;
      }
      return settled;
    },
    // Failed attempts go back to the queue (with a delay) until claim_agent_task's attempt limit.
    async retryTask(task, error) {
      const delayMin = 5 * 2 ** Math.max(0, task.attempts - 1);
      await db.update('agent_tasks', { id: `eq.${task.id}` }, {
        status: task.attempts >= 5 ? 'failed' : 'queued',
        run_after: new Date(Date.now() + delayMin * 60_000).toISOString(),
        error: String(error).slice(0, 2000),
        ...(task.attempts >= 5 ? { finished_at: new Date().toISOString() } : {}),
      });
    },
  };
  return api;
}

// Process every queued task for one agent, using its handler map { kind: async (task) => result }.
export async function drainQueue(c, agent, handlers, { max = 20, log = console } = {}) {
  let done = 0;
  for (; done < max; done += 1) {
    const task = await c.claimTask(agent);
    if (!task) break;
    const handler = handlers[task.kind];
    if (!handler) {
      await c.finishTask(task.id, { ok: false, error: `${agent} has no handler for task kind "${task.kind}"` });
      continue;
    }
    try {
      const result = await handler(task);
      if (result?.awaitingApproval) await c.parkTask(task.id, result.awaitingApproval, result);
      else await c.finishTask(task.id, { ok: true, result: result ?? null });
    } catch (err) {
      log.error?.(`[${agent}] task ${task.kind} failed: ${err.message}`);
      await c.retryTask(task, err.message);
      if (task.attempts >= 5) await c.event(agent, 'task_failed', `${task.kind} failed after ${task.attempts} attempts: ${err.message}`.slice(0, 500), { ref_table: 'agent_tasks', ref_id: task.id }).catch(() => {});
    }
  }
  return done;
}

// Bridge to Mimi, the CMO. Mimi stays the n8n system in mimi-social/; this bridge
// reads her gateway API and turns what it sees into events and tasks for the team,
// and (optionally) drops post ideas into her inbox. Her own review page still
// approves every post, so nothing here publishes anything.
import fs from 'node:fs/promises';
import path from 'node:path';

const AGENT = 'mimi';

export function slug(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'idea';
}

export function briefMarkdown({ topic, angle, link }) {
  return [
    '---',
    'platforms: instagram, facebook, linkedin',
    'publish: review',
    `link: ${link}`,
    '---',
    `${topic}`,
    '',
    `${angle}`,
    '',
    'Suggested by the Growth agent from this week\'s lead search. Needs media before Mimi can draft visuals.',
    '',
  ].join('\n');
}

export function mimiBridge({ c, mimi, cfg, log = console }) {
  async function sync() {
    if (!mimi.enabled) return { skipped: 'MIMI_GATEWAY_KEY not set' };
    const seen = new Set(await c.recall(AGENT, 'seen', []));
    const posts = await mimi.posts();
    let newDrafts = 0;
    for (const p of posts) {
      const k = `${p.id}:${p.status}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (p.status === 'drafted') { newDrafts += 1; await c.event(AGENT, 'post_ready', `Post "${p.id}" is drafted and waiting for your review in Mimi.`, { ref_table: 'mimi_post', ref_id: String(p.id).slice(0, 100) }); }
      if (p.status === 'published') await c.event(AGENT, 'post_published', `Post "${p.id}" was published.`, { ref_table: 'mimi_post', ref_id: String(p.id).slice(0, 100) });
      if (p.status === 'failed' || p.status === 'partial') await c.event(AGENT, 'post_failed', `Post "${p.id}" ${p.status === 'failed' ? 'failed to publish' : 'published on some platforms only'}. Check Mimi.`, { ref_table: 'mimi_post', ref_id: String(p.id).slice(0, 100) });
    }
    const handoffs = await mimi.handoffs();
    let newHandoffs = 0;
    for (const h of handoffs) {
      // A DM handed to a human is a possible lead: tell Growth.
      const queued = await c.sendTask(AGENT, 'growth', 'dm_lead', h, { dedupeKey: `dm:${h.key}:${h.notes?.length ?? 0}` });
      if (queued) newHandoffs += 1;
    }
    await c.remember(AGENT, 'seen', [...seen].slice(-2000));
    return { posts: posts.length, newDrafts, newHandoffs };
  }

  const handlers = {
    // From Growth: a post idea. Written into Mimi's inbox as a brief with publish: review.
    async post_idea(task) {
      if (!cfg.mimi.inboxDir) return { skipped: 'MIMI_INBOX_DIR not set' };
      const { topic, angle } = task.payload ?? {};
      if (!topic || !angle) throw new Error('post_idea needs topic and angle');
      const id = `idea-${new Date().toISOString().slice(0, 10)}-${slug(topic)}`;
      const dir = path.join(cfg.mimi.inboxDir, id);
      await fs.mkdir(dir, { recursive: true });
      const file = path.join(dir, 'brief.md');
      try {
        await fs.writeFile(file, briefMarkdown({ topic, angle, link: cfg.sender.website }), { flag: 'wx' });
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
      }
      await c.event(AGENT, 'post_idea_added', `New post idea in Mimi's inbox: ${topic}`.slice(0, 500), { ref_table: 'mimi_post', ref_id: id });
      return { id };
    },
  };

  return { sync, handlers };
}

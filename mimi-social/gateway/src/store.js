// File-based state for posts, trends and DM history.
// Everything lives inside the media folder the user controls, so it is easy to
// inspect, back up or delete by hand.
//
//   <MEDIA_DIR>/inbox/<post-id>/brief.md          written by the person
//   <MEDIA_DIR>/inbox/<post-id>/*.jpg|png|mp4...  written by the person
//   <MEDIA_DIR>/inbox/<post-id>/.mimi/state.json  written by Mimi
//   <MEDIA_DIR>/.mimi/trends.json                 latest trend brief
//   <MEDIA_DIR>/.mimi/dm-log.json                 DM reply history
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseBrief, planPlatforms } from './brief.js';

const MEDIA_TYPES = {
  '.jpg': ['image', 'image/jpeg'],
  '.jpeg': ['image', 'image/jpeg'],
  '.png': ['image', 'image/png'],
  '.webp': ['image', 'image/webp'],
  '.mp4': ['video', 'video/mp4'],
  '.mov': ['video', 'video/quicktime'],
};

export const STATUSES = ['new', 'drafting', 'drafted', 'approved', 'publishing', 'published', 'partial', 'failed', 'rejected'];

// Which status moves are allowed. Keeps two n8n runs from grabbing the same post.
const TRANSITIONS = {
  new: ['drafting', 'rejected'],
  drafting: ['drafted', 'approved', 'new', 'failed'],
  drafted: ['approved', 'rejected', 'new'],
  approved: ['publishing', 'drafted', 'rejected'],
  publishing: ['published', 'partial', 'failed'],
  partial: ['approved', 'new'],
  failed: ['new', 'approved'],
  rejected: ['new'],
  published: [],
};

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}$/;

export class Store {
  constructor(mediaDir) {
    this.mediaDir = path.resolve(mediaDir);
    this.inbox = path.join(this.mediaDir, 'inbox');
    this.mimiDir = path.join(this.mediaDir, '.mimi');
    this.locks = new Map();
  }

  async init() {
    await fs.mkdir(this.inbox, { recursive: true });
    await fs.mkdir(this.mimiDir, { recursive: true });
  }

  // Serialises writes per key so concurrent requests can't corrupt a JSON file.
  async withLock(key, fn) {
    const prev = this.locks.get(key) ?? Promise.resolve();
    let release;
    const next = new Promise((r) => (release = r));
    this.locks.set(key, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(key) === next) this.locks.delete(key);
    }
  }

  postDir(id) {
    if (!SAFE_ID.test(id)) throw httpError(400, 'Invalid post id');
    return path.join(this.inbox, id);
  }

  async readJson(file, fallback) {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return fallback;
      throw e;
    }
  }

  async writeJson(file, data) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2));
    await fs.rename(tmp, file);
  }

  statePath(id) {
    return path.join(this.postDir(id), '.mimi', 'state.json');
  }

  async listMedia(id) {
    const dir = this.postDir(id);
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const media = [];
    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith('.')) continue;
      const ext = path.extname(e.name).toLowerCase();
      const t = MEDIA_TYPES[ext];
      if (!t) continue;
      const stat = await fs.stat(path.join(dir, e.name));
      media.push({ name: e.name, kind: t[0], mime: t[1], bytes: stat.size });
    }
    media.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return media;
  }

  async getPost(id, defaults = {}) {
    const dir = this.postDir(id);
    let briefText;
    try {
      briefText = await fs.readFile(path.join(dir, 'brief.md'), 'utf8');
    } catch (e) {
      if (e.code === 'ENOENT') return null; // folder still being filled
      throw e;
    }
    const brief = parseBrief(briefText, defaults);
    const media = await this.listMedia(id);
    const plan = planPlatforms(brief, media);
    let state = await this.readJson(this.statePath(id), null);
    if (!state) {
      state = {
        status: 'new',
        token: crypto.randomBytes(18).toString('base64url'),
        createdAt: new Date().toISOString(),
        history: [],
        drafts: null,
        results: {},
      };
      await this.writeJson(this.statePath(id), state);
    }
    return { id, brief, media, plan, ...publicState(state) };
  }

  async listPosts({ status, defaults } = {}) {
    await this.init();
    const entries = await fs.readdir(this.inbox, { withFileTypes: true });
    const posts = [];
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || !SAFE_ID.test(e.name)) continue;
      const post = await this.getPost(e.name, defaults);
      if (!post) continue;
      if (status && post.status !== status) continue;
      posts.push(post);
    }
    posts.sort((a, b) => a.id.localeCompare(b.id));
    return posts;
  }

  async rawState(id) {
    const state = await this.readJson(this.statePath(id), null);
    if (!state) throw httpError(404, 'Post not found or not scanned yet');
    return state;
  }

  async transition(id, to, { from, note, patch } = {}) {
    return this.withLock(id, async () => {
      const state = await this.rawState(id);
      if (from && state.status !== from) {
        throw httpError(409, `Post is "${state.status}", expected "${from}"`);
      }
      if (to !== state.status && !(TRANSITIONS[state.status] ?? []).includes(to)) {
        throw httpError(409, `Cannot move from "${state.status}" to "${to}"`);
      }
      Object.assign(state, patch ?? {});
      if (to === 'new') {
        state.drafts = null;
        state.results = {};
      }
      state.history.push({ at: new Date().toISOString(), from: state.status, to, note: note ?? null });
      state.status = to;
      await this.writeJson(this.statePath(id), state);
      return publicState(state);
    });
  }

  async saveDrafts(id, drafts, { autoApprove } = {}) {
    if (!drafts || typeof drafts !== 'object') throw httpError(400, 'drafts must be an object');
    return this.transition(id, autoApprove ? 'approved' : 'drafted', {
      from: 'drafting',
      note: autoApprove ? 'Drafts saved, auto-approved by brief' : 'Drafts saved, waiting for review',
      patch: { drafts, draftedAt: new Date().toISOString() },
    });
  }

  async updateDrafts(id, drafts) {
    return this.withLock(id, async () => {
      const state = await this.rawState(id);
      if (!['drafted', 'approved'].includes(state.status)) throw httpError(409, `Cannot edit drafts while "${state.status}"`);
      state.drafts = drafts;
      state.history.push({ at: new Date().toISOString(), from: state.status, to: state.status, note: 'Drafts edited by reviewer' });
      await this.writeJson(this.statePath(id), state);
      return publicState(state);
    });
  }

  // Records one platform's publish result. When every planned platform has a
  // result, the post moves to published / partial / failed automatically.
  async recordResult(id, result, plannedPlatforms) {
    const { platform } = result ?? {};
    if (!platform) throw httpError(400, 'platform is required');
    return this.withLock(id, async () => {
      const state = await this.rawState(id);
      if (state.status !== 'publishing') throw httpError(409, `Post is "${state.status}", expected "publishing"`);
      state.results[platform] = {
        ok: Boolean(result.ok),
        remoteId: result.remoteId ?? null,
        url: result.url ?? null,
        error: result.error ? String(result.error).slice(0, 2000) : null,
        at: new Date().toISOString(),
      };
      const done = plannedPlatforms.every((p) => state.results[p]);
      if (done) {
        const oks = plannedPlatforms.filter((p) => state.results[p].ok).length;
        const to = oks === plannedPlatforms.length ? 'published' : oks === 0 ? 'failed' : 'partial';
        state.history.push({ at: new Date().toISOString(), from: state.status, to, note: `${oks}/${plannedPlatforms.length} platforms succeeded` });
        state.status = to;
      }
      await this.writeJson(this.statePath(id), state);
      return publicState(state);
    });
  }

  async findPostByToken(token) {
    const entries = await fs.readdir(this.inbox, { withFileTypes: true });
    for (const e of entries) {
      if (!e.isDirectory() || !SAFE_ID.test(e.name)) continue;
      const state = await this.readJson(path.join(this.inbox, e.name, '.mimi', 'state.json'), null);
      if (state?.token && timingSafeEqualStr(state.token, token)) return { id: e.name, state };
    }
    return null;
  }

  // ---- trends ----
  async getTrends() {
    return this.readJson(path.join(this.mimiDir, 'trends.json'), null);
  }

  async saveTrends(trends) {
    const data = { ...trends, savedAt: new Date().toISOString() };
    await this.writeJson(path.join(this.mimiDir, 'trends.json'), data);
    return data;
  }

  // ---- DM history ----
  // Decides whether Mimi may reply, and whether the "follow us" line is allowed.
  // Rules: at most `maxRepliesPerDay` automated replies per person per 24h,
  // and the follow invitation at most once per person every `ctaCooldownDays`.
  async dmCheck({ platform, userId }, { maxRepliesPerDay = 5, ctaCooldownDays = 30 } = {}) {
    if (!platform || !userId) throw httpError(400, 'platform and userId are required');
    const log = await this.readJson(path.join(this.mimiDir, 'dm-log.json'), {});
    const key = `${platform}:${userId}`;
    const entry = log[key] ?? { replies: [], ctaAt: null, handoff: false };
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    const recent = entry.replies.filter((t) => Date.parse(t) > dayAgo).length;
    const ctaAllowed = !entry.ctaAt || Date.parse(entry.ctaAt) < Date.now() - ctaCooldownDays * 24 * 3600 * 1000;
    return {
      replyAllowed: !entry.handoff && recent < maxRepliesPerDay,
      ctaAllowed,
      isFirstContact: entry.replies.length === 0,
      handoff: entry.handoff,
      recentReplies: recent,
    };
  }

  async dmLog({ platform, userId, sentCta, handoff, summary }) {
    if (!platform || !userId) throw httpError(400, 'platform and userId are required');
    return this.withLock('dm-log', async () => {
      const file = path.join(this.mimiDir, 'dm-log.json');
      const log = await this.readJson(file, {});
      const key = `${platform}:${userId}`;
      const entry = log[key] ?? { replies: [], ctaAt: null, handoff: false, notes: [] };
      entry.replies = [...entry.replies.slice(-50), new Date().toISOString()];
      if (sentCta) entry.ctaAt = new Date().toISOString();
      if (handoff) entry.handoff = true;
      if (summary) entry.notes = [...(entry.notes ?? []).slice(-20), { at: new Date().toISOString(), summary: String(summary).slice(0, 500) }];
      log[key] = entry;
      await this.writeJson(file, log);
      return entry;
    });
  }

  async dmHandoffs() {
    const log = await this.readJson(path.join(this.mimiDir, 'dm-log.json'), {});
    return Object.entries(log)
      .filter(([, v]) => v.handoff)
      .map(([k, v]) => ({ key: k, lastReply: v.replies.at(-1), notes: v.notes ?? [] }));
  }

  async clearHandoff(key) {
    return this.withLock('dm-log', async () => {
      const file = path.join(this.mimiDir, 'dm-log.json');
      const log = await this.readJson(file, {});
      if (!log[key]) throw httpError(404, 'Unknown conversation');
      log[key].handoff = false;
      await this.writeJson(file, log);
      return log[key];
    });
  }
}

function publicState(state) {
  const { token, ...rest } = state;
  return { ...rest, hasToken: Boolean(token) };
}

export function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

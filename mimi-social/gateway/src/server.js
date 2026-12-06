// Mimi Gateway: the small service that sits between your media folder,
// n8n, and the internet. Zero npm dependencies (Node 20+).
//
// Two HTTP servers, on purpose:
//   ADMIN  (default :8080) — review UI + JSON API for n8n. Never expose it to the internet.
//   PUBLIC (default :8081) — only two things: media files of APPROVED posts (Meta must
//                            download them from a public URL) and the Meta webhook.
//                            This is the only port your tunnel should point to.
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Store, httpError, timingSafeEqualStr } from './store.js';
import { buildJobs } from './plan.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_MEDIA_STATUSES = new Set(['approved', 'publishing', 'published', 'partial']);
const VISION_MAX_BYTES = 3_700_000; // base64 grows ~33%; Claude's image limit is 5 MB
const VISION_MAX_IMAGES = 3;

export function loadConfig(env = process.env) {
  const cfg = {
    mediaDir: env.MIMI_MEDIA_DIR ?? '/data/media',
    configFile: env.MIMI_CONFIG_FILE ?? '/config/mimi.config.json',
    adminPort: Number(env.ADMIN_PORT ?? 8080),
    publicPort: Number(env.PUBLIC_PORT ?? 8081),
    adminKey: env.MIMI_GATEWAY_KEY ?? '',
    publicBaseUrl: env.PUBLIC_BASE_URL ?? '',
    adminBaseUrl: env.ADMIN_BASE_URL ?? 'http://gateway:8080',
    metaVerifyToken: env.META_VERIFY_TOKEN ?? '',
    metaAppSecret: env.META_APP_SECRET ?? '',
    n8nDmWebhookUrl: env.N8N_DM_WEBHOOK_URL ?? 'http://n8n:5678/webhook/mimi-dm',
    n8nDmWebhookSecret: env.N8N_DM_WEBHOOK_SECRET ?? '',
  };
  if (!cfg.adminKey || cfg.adminKey.length < 16) throw new Error('MIMI_GATEWAY_KEY must be set (16+ characters)');
  return cfg;
}

async function readMimiConfig(file) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw httpError(500, `Cannot parse ${file}: ${e.message}`);
  }
}

async function readBody(req, limit = 2_000_000) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw httpError(413, 'Body too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw httpError(400, 'Invalid JSON');
  }
}

function send(res, status, data, headers = {}) {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(status, {
    'content-type': typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json',
    'x-content-type-options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

async function streamFile(res, file, mime, req) {
  const stat = await fsp.stat(file);
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
  const headers = { 'content-type': mime, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    start = Math.max(0, start);
    end = Math.min(end, stat.size - 1);
    if (start > end) return send(res, 416, 'Range not satisfiable', { 'content-range': `bytes */${stat.size}` });
    res.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${stat.size}` });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'content-length': stat.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).pipe(res);
}

function route(method, pattern) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '/?$');
  return (req, url) => {
    if (req.method !== method && !(method === 'GET' && req.method === 'HEAD')) return null;
    const m = url.pathname.match(re);
    if (!m) return null;
    return Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
  };
}

// ---------------------------------------------------------------- admin app
export function createAdminServer(cfg, store) {
  const routes = [];
  const on = (method, pattern, handler) => routes.push([route(method, pattern), handler]);
  const defaults = async () => (await readMimiConfig(cfg.configFile)).defaults ?? {};

  on('GET', '/health', async () => ({ ok: true }));

  on('GET', '/', async (req, res) => {
    const html = await fsp.readFile(path.join(here, 'review.html'), 'utf8');
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': "default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
    });
    res.end(html);
    return undefined;
  });

  on('GET', '/api/config', async () => readMimiConfig(cfg.configFile));

  on('GET', '/api/posts', async (req, res, p, url) => ({
    posts: await store.listPosts({ status: url.searchParams.get('status') || undefined, defaults: await defaults() }),
  }));

  on('GET', '/api/posts/:id', async (req, res, p) => {
    const post = await store.getPost(p.id, await defaults());
    if (!post) throw httpError(404, 'Post not found (missing brief.md?)');
    return post;
  });

  // Atomically moves a post between states, e.g. new -> drafting. n8n calls this
  // before working on a post, so two overlapping runs can never both take it.
  on('POST', '/api/posts/:id/claim', async (req, res, p) => {
    const { from, to } = await readJsonBody(req);
    if (!from || !to) throw httpError(400, 'from and to are required');
    return store.transition(p.id, to, { from, note: 'Claimed by n8n' });
  });

  on('POST', '/api/posts/:id/status', async (req, res, p) => {
    const { to, note } = await readJsonBody(req);
    return store.transition(p.id, to, { note });
  });

  on('POST', '/api/posts/:id/drafts', async (req, res, p) => {
    const { drafts } = await readJsonBody(req);
    const post = await store.getPost(p.id, await defaults());
    if (!post) throw httpError(404, 'Post not found');
    return store.saveDrafts(p.id, drafts, { autoApprove: post.brief.publish === 'auto' });
  });

  on('PUT', '/api/posts/:id/drafts', async (req, res, p) => {
    const { drafts } = await readJsonBody(req);
    return store.updateDrafts(p.id, drafts);
  });

  on('POST', '/api/posts/:id/approve', async (req, res, p) => store.transition(p.id, 'approved', { from: 'drafted', note: 'Approved in review UI' }));
  on('POST', '/api/posts/:id/reject', async (req, res, p) => store.transition(p.id, 'rejected', { note: 'Rejected in review UI' }));
  on('POST', '/api/posts/:id/regenerate', async (req, res, p) => store.transition(p.id, 'new', { note: 'Regenerate requested' }));

  on('GET', '/api/posts/:id/jobs', async (req, res, p) => {
    if (!cfg.publicBaseUrl) throw httpError(500, 'PUBLIC_BASE_URL is not set; Meta cannot download media without it');
    const post = await store.getPost(p.id, await defaults());
    if (!post) throw httpError(404, 'Post not found');
    const state = await store.rawState(p.id);
    const jobs = buildJobs({
      post: { ...post, token: state.token },
      publicBaseUrl: cfg.publicBaseUrl,
      adminBaseUrl: cfg.adminBaseUrl,
      config: await readMimiConfig(cfg.configFile),
    });
    return { postId: p.id, jobs, skipped: post.plan.skipped };
  });

  on('POST', '/api/posts/:id/result', async (req, res, p) => {
    const result = await readJsonBody(req);
    const post = await store.getPost(p.id, await defaults());
    if (!post) throw httpError(404, 'Post not found');
    return store.recordResult(p.id, result, post.plan.ok);
  });

  // Images as Claude content blocks, so Mimi can "see" the photos she writes about.
  on('GET', '/api/posts/:id/vision', async (req, res, p) => {
    const media = await store.listMedia(p.id);
    const blocks = [];
    const skipped = [];
    for (const m of media.filter((x) => x.kind === 'image')) {
      if (blocks.length >= VISION_MAX_IMAGES) break;
      if (m.bytes > VISION_MAX_BYTES) {
        skipped.push(`${m.name} is over 3.7 MB, not shown to the model`);
        continue;
      }
      const data = await fsp.readFile(path.join(store.postDir(p.id), m.name));
      blocks.push({ type: 'image', source: { type: 'base64', media_type: m.mime, data: data.toString('base64') } });
    }
    const videos = media.filter((x) => x.kind === 'video').map((v) => v.name);
    return { blocks, skipped, videos };
  });

  on('GET', '/api/posts/:id/file/:name', async (req, res, p) => {
    const media = await store.listMedia(p.id);
    const m = media.find((x) => x.name === p.name);
    if (!m) throw httpError(404, 'File not found');
    await streamFile(res, path.join(store.postDir(p.id), m.name), m.mime, req);
    return undefined;
  });

  on('GET', '/api/trends/latest', async () => (await store.getTrends()) ?? { summary: '', savedAt: null });
  on('POST', '/api/trends', async (req) => store.saveTrends(await readJsonBody(req)));

  on('POST', '/api/dm/check', async (req) => {
    const body = await readJsonBody(req);
    const dm = (await readMimiConfig(cfg.configFile)).dm ?? {};
    return store.dmCheck(body, dm);
  });
  on('POST', '/api/dm/log', async (req) => store.dmLog(await readJsonBody(req)));
  on('GET', '/api/dm/handoffs', async () => ({ handoffs: await store.dmHandoffs() }));
  on('POST', '/api/dm/handoffs/:key/clear', async (req, res, p) => store.clearHandoff(p.key));

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        const key = req.headers['x-mimi-key'] ?? '';
        if (!timingSafeEqualStr(key, cfg.adminKey)) throw httpError(401, 'Missing or wrong x-mimi-key header');
      }
      for (const [match, handler] of routes) {
        const params = match(req, url);
        if (!params) continue;
        const out = await handler(req, res, params, url);
        if (out !== undefined && !res.headersSent) send(res, 200, out);
        return;
      }
      send(res, 404, { error: 'Not found' });
    } catch (e) {
      if (!res.headersSent) send(res, e.status ?? 500, { error: e.message });
      if (!e.status) console.error('[admin]', e);
    }
  });
}

// --------------------------------------------------------------- public app
export function verifyMetaSignature(rawBody, header, appSecret) {
  if (!appSecret || !header?.startsWith('sha256=')) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  return timingSafeEqualStr(header, expected);
}

export function createPublicServer(cfg, store, { forward = defaultForward } = {}) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true });

      // Meta webhook verification handshake (when you click "Verify and save").
      if (url.pathname === '/meta/webhook' && req.method === 'GET') {
        const mode = url.searchParams.get('hub.mode');
        const token = url.searchParams.get('hub.verify_token') ?? '';
        const challenge = url.searchParams.get('hub.challenge') ?? '';
        if (mode === 'subscribe' && cfg.metaVerifyToken && timingSafeEqualStr(token, cfg.metaVerifyToken)) {
          return send(res, 200, challenge);
        }
        return send(res, 403, 'Forbidden');
      }

      // Incoming DMs. Check Meta's signature, answer 200 fast, hand off to n8n.
      if (url.pathname === '/meta/webhook' && req.method === 'POST') {
        const raw = await readBody(req, 1_000_000);
        if (!verifyMetaSignature(raw, req.headers['x-hub-signature-256'], cfg.metaAppSecret)) {
          return send(res, 401, 'Bad signature');
        }
        send(res, 200, 'EVENT_RECEIVED');
        forward(cfg, raw).catch((e) => console.error('[webhook] forward to n8n failed:', e.message));
        return;
      }

      // Media for approved posts only: /m/<unguessable-token>/<file>
      const m = url.pathname.match(/^\/m\/([A-Za-z0-9_-]{16,64})\/([^/]+)$/);
      if (m && (req.method === 'GET' || req.method === 'HEAD')) {
        const found = await store.findPostByToken(m[1]);
        if (!found || !PUBLIC_MEDIA_STATUSES.has(found.state.status)) return send(res, 404, 'Not found');
        const name = decodeURIComponent(m[2]);
        const media = await store.listMedia(found.id);
        const file = media.find((x) => x.name === name);
        if (!file) return send(res, 404, 'Not found');
        return streamFile(res, path.join(store.postDir(found.id), file.name), file.mime, req);
      }

      send(res, 404, 'Not found');
    } catch (e) {
      if (!res.headersSent) send(res, e.status ?? 500, e.status ? e.message : 'Internal error');
      if (!e.status) console.error('[public]', e);
    }
  });
}

async function defaultForward(cfg, raw) {
  const r = await fetch(cfg.n8nDmWebhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-mimi-webhook-secret': cfg.n8nDmWebhookSecret },
    body: raw,
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`n8n answered ${r.status}`);
}

// ---------------------------------------------------------------- main
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cfg = loadConfig();
  const store = new Store(cfg.mediaDir);
  await store.init();
  createAdminServer(cfg, store).listen(cfg.adminPort, () => console.log(`[mimi] admin UI/API on :${cfg.adminPort}`));
  createPublicServer(cfg, store).listen(cfg.publicPort, () => console.log(`[mimi] public media/webhook on :${cfg.publicPort}`));
  if (!cfg.publicBaseUrl) console.warn('[mimi] PUBLIC_BASE_URL is empty: publishing to Meta will fail until the tunnel is set up');
  if (!cfg.metaAppSecret) console.warn('[mimi] META_APP_SECRET is empty: DM webhook will reject every event');
}

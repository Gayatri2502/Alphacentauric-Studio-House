import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseBrief, planPlatforms } from '../src/brief.js';
import { buildJobs, normaliseHashtags, xLength } from '../src/plan.js';
import { Store } from '../src/store.js';
import { createAdminServer, createPublicServer, verifyMetaSignature } from '../src/server.js';

const KEY = 'test-key-0123456789abcdef';

async function tmpMedia() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mimi-'));
  return dir;
}

async function addPost(dir, id, brief, files = {}) {
  const p = path.join(dir, 'inbox', id);
  await fs.mkdir(p, { recursive: true });
  await fs.writeFile(path.join(p, 'brief.md'), brief);
  for (const [name, content] of Object.entries(files)) await fs.writeFile(path.join(p, name), content);
}

function listen(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`)));
}

test('parseBrief reads front matter, aliases and defaults', () => {
  const b = parseBrief(`---\nplatforms: IG, twitter, linkedin, tiktok\ninstagram_format: Reel  # comment\npublish: auto\n---\nLaunch of our CRM kit.`);
  assert.deepEqual(b.platforms, ['instagram', 'x', 'linkedin']);
  assert.equal(b.instagramFormat, 'reel');
  assert.equal(b.publish, 'auto');
  assert.equal(b.context, 'Launch of our CRM kit.');
  assert.match(b.warnings[0], /tiktok/);
  const plain = parseBrief('Just text, no front matter');
  assert.equal(plain.publish, 'review');
  assert.equal(plain.platforms.length, 6);
});

test('planPlatforms skips what the media cannot support', () => {
  const brief = parseBrief('---\nplatforms: instagram, youtube, threads\ninstagram_format: reel\n---\nx');
  const plan = planPlatforms(brief, [{ name: 'a.jpg', kind: 'image' }]);
  assert.deepEqual(plan.ok, ['threads']);
  assert.equal(plan.skipped.length, 2);
});

test('hashtags are capped at 5 and X text respects 280 with links counted as 23', () => {
  assert.deepEqual(normaliseHashtags(['#AI', 'ai', 'SaaS!', 'crm', 'n8n', 'automation', 'extra'], 5), ['#AI', '#SaaS', '#crm', '#n8n', '#automation']);
  assert.equal(xLength('see https://example.com/very/long/path/that/is/long'), 4 + 23);
});

test('buildJobs maps formats per platform', () => {
  const post = {
    id: 'p1',
    token: 'tok_abcdefghijklmnop',
    brief: parseBrief('---\nplatforms: instagram, facebook, threads, linkedin, youtube, x\ninstagram_format: carousel\nyoutube_format: short\nlink: https://alphacentauric.com\n---\nctx'),
    media: [
      { name: '1.jpg', kind: 'image', mime: 'image/jpeg' },
      { name: '2.png', kind: 'image', mime: 'image/png' },
      { name: 'clip.mp4', kind: 'video', mime: 'video/mp4' },
    ],
    drafts: {
      instagram: { caption: 'Hello #inline world', hashtags: ['a', 'b', 'c', 'd', 'e', 'f'] },
      facebook: { message: 'fb' },
      threads: { text: 't'.repeat(600) },
      linkedin: { commentary: 'li' },
      youtube: { title: 'My short', description: 'desc', tags: ['ai', 'crm'] },
      x: { text: 'Check https://alphacentauric.com ' + 'y'.repeat(300) },
    },
  };
  post.plan = planPlatforms(post.brief, post.media);
  const jobs = buildJobs({ post, publicBaseUrl: 'https://media.example.com/', adminBaseUrl: 'http://gateway:8080', config: {} });
  const by = Object.fromEntries(jobs.map((j) => [j.platform, j]));
  assert.equal(by.instagram.kind, 'carousel');
  assert.equal(by.instagram.children.length, 3);
  assert.equal(by.instagram.children[2].mediaType, 'VIDEO');
  assert.equal(by.instagram.caption.match(/#/g).length, 5, 'inline hashtag stripped, 5 tags kept');
  assert.equal(by.instagram.children[0].url, 'https://media.example.com/m/tok_abcdefghijklmnop/1.jpg');
  assert.equal(by.facebook.kind, 'video');
  assert.equal([...by.threads.text].length, 500);
  assert.equal(by.linkedin.kind, 'image');
  assert.equal(by.linkedin.fileUrl, 'http://gateway:8080/api/posts/p1/file/1.jpg');
  assert.match(by.youtube.title, /#Shorts$/);
  assert.equal(by.youtube.privacyStatus, 'private');
  assert.ok(!by.x.text.includes('http'), 'links removed from X by default');
  assert.ok(xLength(by.x.text) <= 280);
});

test('full lifecycle over HTTP: scan, claim, drafts, approve, jobs, media, results', async () => {
  const dir = await tmpMedia();
  await addPost(dir, 'launch-1', '---\nplatforms: instagram, threads\n---\nNew CRM template', { 'cover.jpg': Buffer.from([0xff, 0xd8, 0xff, 0xd9]) });
  const store = new Store(dir);
  await store.init();
  const cfg = { adminKey: KEY, configFile: path.join(dir, 'none.json'), publicBaseUrl: 'https://pub.example', adminBaseUrl: 'http://gateway:8080', metaVerifyToken: 'vt', metaAppSecret: 'secret' };
  const admin = createAdminServer(cfg, store);
  const pub = createPublicServer(cfg, store, { forward: async () => {} });
  const A = await listen(admin);
  const P = await listen(pub);
  const call = (p, opts = {}) => fetch(A + p, { ...opts, headers: { 'x-mimi-key': KEY, 'content-type': 'application/json' } });
  try {
    assert.equal((await fetch(A + '/api/posts')).status, 401);
    const { posts } = await (await call('/api/posts?status=new')).json();
    assert.equal(posts.length, 1);
    assert.ok(!('token' in posts[0]), 'token never leaks through the API');

    // second claim must fail: protects against overlapping n8n runs
    assert.equal((await call('/api/posts/launch-1/claim', { method: 'POST', body: JSON.stringify({ from: 'new', to: 'drafting' }) })).status, 200);
    assert.equal((await call('/api/posts/launch-1/claim', { method: 'POST', body: JSON.stringify({ from: 'new', to: 'drafting' }) })).status, 409);

    const vision = await (await call('/api/posts/launch-1/vision')).json();
    assert.equal(vision.blocks.length, 1);
    assert.equal(vision.blocks[0].source.media_type, 'image/jpeg');

    const drafts = { instagram: { caption: 'cap', hashtags: ['crm'] }, threads: { text: 'thr' } };
    const saved = await (await call('/api/posts/launch-1/drafts', { method: 'POST', body: JSON.stringify({ drafts }) })).json();
    assert.equal(saved.status, 'drafted');

    const state = JSON.parse(await fs.readFile(path.join(dir, 'inbox/launch-1/.mimi/state.json'), 'utf8'));
    // media is NOT public before approval
    assert.equal((await fetch(`${P}/m/${state.token}/cover.jpg`)).status, 404);

    await call('/api/posts/launch-1/approve', { method: 'POST' });
    assert.equal((await fetch(`${P}/m/${state.token}/cover.jpg`)).status, 200);
    assert.equal((await fetch(`${P}/m/${'x'.repeat(24)}/cover.jpg`)).status, 404);

    const { jobs } = await (await call('/api/posts/launch-1/jobs')).json();
    assert.equal(jobs.length, 2);

    await call('/api/posts/launch-1/claim', { method: 'POST', body: JSON.stringify({ from: 'approved', to: 'publishing' }) });
    let r = await (await call('/api/posts/launch-1/result', { method: 'POST', body: JSON.stringify({ platform: 'instagram', ok: true, remoteId: '1' }) })).json();
    assert.equal(r.status, 'publishing');
    r = await (await call('/api/posts/launch-1/result', { method: 'POST', body: JSON.stringify({ platform: 'threads', ok: false, error: 'boom' }) })).json();
    assert.equal(r.status, 'partial');

    // admin is not reachable through the public port
    assert.equal((await fetch(P + '/api/posts')).status, 404);
  } finally {
    admin.close();
    pub.close();
  }
});

test('Meta webhook: verify handshake and HMAC signature', async () => {
  const dir = await tmpMedia();
  const store = new Store(dir);
  await store.init();
  const forwarded = [];
  const cfg = { metaVerifyToken: 'verify-me', metaAppSecret: 'app-secret' };
  const pub = createPublicServer(cfg, store, { forward: async (_c, raw) => forwarded.push(raw.toString()) });
  const P = await listen(pub);
  try {
    const ok = await fetch(`${P}/meta/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=12345`);
    assert.equal(await ok.text(), '12345');
    assert.equal((await fetch(`${P}/meta/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1`)).status, 403);

    const body = JSON.stringify({ object: 'instagram', entry: [] });
    const sig = 'sha256=' + crypto.createHmac('sha256', 'app-secret').update(body).digest('hex');
    assert.equal((await fetch(`${P}/meta/webhook`, { method: 'POST', body, headers: { 'x-hub-signature-256': 'sha256=bad' } })).status, 401);
    assert.equal((await fetch(`${P}/meta/webhook`, { method: 'POST', body, headers: { 'x-hub-signature-256': sig } })).status, 200);
    await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(forwarded, [body]);
    assert.equal(verifyMetaSignature(Buffer.from(body), sig, ''), false, 'no secret configured means reject');
  } finally {
    pub.close();
  }
});

test('DM limits: follow invitation once, handoff stops replies', async () => {
  const dir = await tmpMedia();
  const store = new Store(dir);
  await store.init();
  const u = { platform: 'instagram', userId: '42' };
  let c = await store.dmCheck(u);
  assert.equal(c.ctaAllowed, true);
  assert.equal(c.isFirstContact, true);
  await store.dmLog({ ...u, sentCta: true });
  c = await store.dmCheck(u);
  assert.equal(c.ctaAllowed, false);
  assert.equal(c.replyAllowed, true);
  await store.dmLog({ ...u, handoff: true, summary: 'Asked for a quote' });
  c = await store.dmCheck(u);
  assert.equal(c.replyAllowed, false);
  await store.clearHandoff('instagram:42');
  assert.equal((await store.dmCheck(u)).replyAllowed, true);
});

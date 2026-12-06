// Generates the n8n workflow JSON files in ../workflows from readable code.
// Edit this file, then run:  node scripts/build-workflows.mjs
// (You can also edit the workflows visually in n8n and re-export them.)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'workflows');
const GW = 'http://gateway:8080';

// Credentials are referenced by fixed ids so `npm run import` wires everything
// up without re-selecting credentials node by node.
export const CREDS = {
  gateway: { type: 'httpHeaderAuth', id: 'mimiGatewayKey01', name: 'Mimi Gateway Key' },
  anthropic: { type: 'httpHeaderAuth', id: 'mimiAnthropic001', name: 'Anthropic API Key' },
  meta: { type: 'httpQueryAuth', id: 'mimiMetaPage0001', name: 'Meta Page Token' },
  threads: { type: 'httpQueryAuth', id: 'mimiThreads00001', name: 'Threads Token' },
  linkedin: { type: 'linkedInOAuth2Api', id: 'mimiLinkedIn0001', name: 'LinkedIn account', predefined: true },
  x: { type: 'twitterOAuth2Api', id: 'mimiXAccount0001', name: 'X account', predefined: true },
  youtube: { type: 'youTubeOAuth2Api', id: 'mimiYouTube00001', name: 'YouTube account', predefined: true },
  webhook: { type: 'httpHeaderAuth', id: 'mimiDmWebhook001', name: 'Mimi DM Webhook Secret' },
};

const CFG = "$('Load config').first().json";

class Flow {
  constructor(name, id) {
    this.name = name;
    this.id = id;
    this.nodes = [];
    this.connections = {};
    this.col = 0;
  }
  add(node, pos) {
    // Sticky notes carry their own position; other nodes default to the next column.
    if (!pos && node.__pos) pos = node.__pos;
    delete node.__pos;
    const [x, y] = pos ?? [this.col++ * 240, 0];
    node.id = `${this.id}-${this.nodes.length + 1}`;
    node.position = [x, y];
    this.nodes.push(node);
    return node.name;
  }
  // connect(from, to, outputIndex)
  link(from, to, out = 0) {
    const c = (this.connections[from] ??= { main: [] });
    while (c.main.length <= out) c.main.push([]);
    c.main[out].push({ node: to, type: 'main', index: 0 });
  }
  chain(...names) {
    for (let i = 0; i < names.length - 1; i++) this.link(names[i], names[i + 1]);
  }
  toJSON() {
    return {
      name: this.name,
      id: this.id,
      active: false,
      nodes: this.nodes,
      connections: this.connections,
      settings: { executionOrder: 'v1', saveManualExecutions: true, callerPolicy: 'workflowsFromSameOwner' },
      pinData: {},
      meta: { templateCredsSetupCompleted: true },
      tags: [],
    };
  }
}

function credBlock(key) {
  const c = CREDS[key];
  return { [c.type]: { id: c.id, name: c.name } };
}

function http(name, { method = 'GET', url, auth, headers, query, json, binaryField, responseFile, full, onError, timeout = 60000 }) {
  const parameters = { method, url };
  if (auth) {
    const c = CREDS[auth];
    if (c.predefined) {
      parameters.authentication = 'predefinedCredentialType';
      parameters.nodeCredentialType = c.type;
    } else {
      parameters.authentication = 'genericCredentialType';
      parameters.genericAuthType = c.type;
    }
  }
  if (query) {
    parameters.sendQuery = true;
    parameters.specifyQuery = 'json';
    parameters.jsonQuery = query;
  }
  if (headers) {
    parameters.sendHeaders = true;
    parameters.headerParameters = { parameters: Object.entries(headers).map(([name, value]) => ({ name, value })) };
  }
  if (json) {
    parameters.sendBody = true;
    parameters.specifyBody = 'json';
    parameters.jsonBody = json;
  }
  if (binaryField) {
    parameters.sendBody = true;
    parameters.contentType = 'binaryData';
    parameters.inputDataFieldName = binaryField;
  }
  const response = {};
  if (full) response.fullResponse = true;
  if (responseFile) {
    response.responseFormat = 'file';
    response.outputPropertyName = 'data';
  }
  parameters.options = { timeout, ...(Object.keys(response).length ? { response: { response } } : {}) };
  const node = {
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    parameters,
    retryOnFail: method === 'GET',
    maxTries: 3,
    waitBetweenTries: 3000,
  };
  if (auth) node.credentials = credBlock(auth);
  if (onError) node.onError = onError;
  return node;
}

const gw = (name, method, pathExpr, extra = {}) => http(name, { method, url: `=${GW}${pathExpr}`, auth: 'gateway', ...extra });

function code(name, js, mode = 'runOnceForEachItem') {
  return { name, type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { mode, jsCode: js.trim() } };
}

function sw(name, outputs, expr) {
  return { name, type: 'n8n-nodes-base.switch', typeVersion: 3.2, parameters: { mode: 'expression', numberOutputs: outputs, output: expr } };
}

function wait(name, secondsExpr) {
  return { name, type: 'n8n-nodes-base.wait', typeVersion: 1.1, parameters: { resume: 'timeInterval', amount: secondsExpr, unit: 'seconds' }, webhookId: `${name.replace(/\W+/g, '-').toLowerCase()}-wait` };
}

function schedule(name, cron) {
  return {
    name,
    type: 'n8n-nodes-base.scheduleTrigger',
    typeVersion: 1.2,
    parameters: { rule: { interval: [{ field: 'cronExpression', expression: cron }] } },
  };
}

function note(content, [x, y], [w, h] = [420, 260]) {
  return { name: `Note ${Math.round(x)}-${Math.round(y)}`, type: 'n8n-nodes-base.stickyNote', typeVersion: 1, parameters: { content, width: w, height: h }, __pos: [x, y] };
}

const manual = () => ({ name: 'Run now (manual)', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, parameters: {} });

const noop = (name) => ({ name, type: 'n8n-nodes-base.noOp', typeVersion: 1, parameters: {} });

function claudeRequest(name, bodyExpr) {
  return http(name, {
    method: 'POST',
    url: `={{ ${CFG}.endpoints.anthropic }}/v1/messages`,
    auth: 'anthropic',
    headers: { 'anthropic-version': '2023-06-01' },
    json: bodyExpr,
    timeout: 300000,
    onError: 'continueErrorOutput',
  });
}

// Shared JS used inside Code nodes to read Claude's reply.
const READ_CLAUDE = `
function claudeText(resp) {
  if (!resp || !Array.isArray(resp.content)) throw new Error('Unexpected Claude response: ' + JSON.stringify(resp).slice(0, 500));
  if (resp.stop_reason === 'refusal') throw new Error('Claude declined this request');
  return resp.content.filter(b => b.type === 'text').map(b => b.text).join('\\n').trim();
}`;

// =====================================================================
// 1. Trend Radar — daily web research feeding every caption Mimi writes
// =====================================================================
function trendRadar() {
  const f = new Flow('Mimi · 1 Trend Radar', 'mimiTrendRadar01');
  f.add(note(`## Mimi · Trend Radar\nRuns every day at 07:00 (container time zone, see GENERIC_TIMEZONE).\n\nAsks Claude to search the web for what is trending in Alphacentauric's niches, then saves a short brief that the Draft Writer reads.\n\n**Honest limit:** this is web research, not platform analytics. No public API gives real-time "what is viral on Instagram right now" data.`, [-40, -340], [520, 260]));
  const t = f.add(schedule('Every day 07:00', '0 7 * * *'));
  const c = f.add(gw('Load config', 'GET', '/api/config'));
  const b = f.add(code('Build research request', `
const cfg = $json;
const niches = (cfg.brand?.niches ?? []).join('; ');
const platforms = 'Instagram (Reels, posts, stories), Threads, X, LinkedIn, Facebook, YouTube and YouTube Shorts';
const today = new Date().toISOString().slice(0, 10);
const prompt = [
  'Today is ' + today + '. You are Mimi, the AI CMO of ' + (cfg.brand?.name ?? 'Alphacentauric') + '.',
  'Research what is trending RIGHT NOW (last 14 days) for these niches: ' + niches + '.',
  'Target audience: ' + (cfg.brand?.audience ?? '') + '.',
  'Cover: rising topics and questions, content formats that are working on ' + platforms + ', hooks, and search keywords people use.',
  'Only report things you found in sources from the last 30 days. Say when evidence is thin. Do not invent statistics.',
  'Finish with ONE fenced json block shaped exactly like:',
  '{"summary": "5-8 sentence brief", "topics": [{"topic": "", "why_now": "", "source": "url"}], "keywords": [""], "hashtags": {"instagram": [""], "linkedin": [""], "x": [""], "youtube": [""]}, "formats": [""], "avoid": [""]}'
].join('\\n');
return { json: {
  model: cfg.llm?.model ?? 'claude-opus-5-5',
  max_tokens: 16000,
  output_config: { effort: cfg.llm?.researchEffort ?? 'medium' },
  tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: cfg.llm?.maxSearches ?? 8 }],
  messages: [{ role: 'user', content: prompt }]
}};
`));
  const r = f.add(claudeRequest('Claude: research trends', '={{ JSON.stringify($json) }}'));
  const x = f.add(code('Extract trend brief', `
${READ_CLAUDE}
const text = claudeText($json);
const m = text.match(/\`\`\`json\\s*([\\s\\S]*?)\`\`\`/);
let brief;
try { brief = JSON.parse(m ? m[1] : text); } catch (e) { brief = { summary: text.slice(0, 4000), parseError: true }; }
const sources = [];
for (const b of $json.content) if (b.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const s of b.content) if (s.url) sources.push({ title: s.title, url: s.url });
return { json: { ...brief, sources: sources.slice(0, 30), model: $json.model } };
`));
  const s = f.add(gw('Save trend brief', 'POST', '/api/trends', { json: '={{ JSON.stringify($json) }}' }));
  const e = f.add(code('Research failed', `throw new Error('Trend research failed: ' + JSON.stringify($json.error ?? $json).slice(0, 800));`), [5 * 240, 200]);
  const m = f.add(manual(), [0, 180]);
  f.chain(t, c, b, r, x, s);
  f.link(m, c);
  f.link(r, e, 1);
  return f;
}

// =====================================================================
// 2. Draft Writer — reads new posts in the inbox and writes captions
// =====================================================================
const DRAFT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['strategy_note', 'keywords', 'instagram', 'facebook', 'threads', 'linkedin', 'youtube', 'x'],
  properties: {
    strategy_note: { type: 'string', description: 'Two sentences: which trend/angle you used and why' },
    keywords: { type: 'array', items: { type: 'string' } },
    instagram: {
      type: 'object', additionalProperties: false, required: ['caption', 'hashtags', 'alt_text'],
      properties: { caption: { type: 'string' }, hashtags: { type: 'array', items: { type: 'string' } }, alt_text: { type: 'string' } },
    },
    facebook: { type: 'object', additionalProperties: false, required: ['message'], properties: { message: { type: 'string' } } },
    threads: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
    linkedin: { type: 'object', additionalProperties: false, required: ['commentary'], properties: { commentary: { type: 'string' } } },
    youtube: {
      type: 'object', additionalProperties: false, required: ['title', 'description', 'tags'],
      properties: { title: { type: 'string' }, description: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
    },
    x: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
  },
};

function draftWriter() {
  const f = new Flow('Mimi · 2 Draft Writer', 'mimiDraftWriter1');
  f.add(note(`## Mimi · Draft Writer\nEvery 10 minutes: finds folders in media/inbox with a brief.md that Mimi has not seen, looks at the photos, reads the latest trend brief, and writes platform-specific captions, hashtags and keywords.\n\nDrafts wait for your approval at http://localhost:8080 unless the brief says \`publish: auto\`.`, [-40, -340], [520, 240]));
  const t = f.add(schedule('Every 10 minutes', '*/10 * * * *'));
  const c = f.add(gw('Load config', 'GET', '/api/config'));
  const l = f.add(gw('List new posts', 'GET', '/api/posts?status=new'));
  const s = f.add(code('One item per post', `return $input.first().json.posts.map(p => ({ json: p }));`, 'runOnceForAllItems'));
  const k = f.add(gw('Claim post', 'POST', "/api/posts/{{ encodeURIComponent($json.id) }}/claim", { json: '={{ JSON.stringify({ from: "new", to: "drafting" }) }}', onError: 'continueErrorOutput' }));
  const v = f.add(gw('Get images for vision', 'GET', "/api/posts/{{ encodeURIComponent($('One item per post').item.json.id) }}/vision"));
  const tr = f.add(gw('Get latest trends', 'GET', '/api/trends/latest'));
  const b = f.add(code('Build caption prompt', `
const cfg = ${CFG};
const post = $('One item per post').item.json;
const vision = $('Get images for vision').item.json;
const trends = $json;
const brand = cfg.brand ?? {};
const system = [
  'You are Mimi, the AI Chief Marketing Officer of ' + (brand.name ?? 'Alphacentauric') + '.',
  'About the company: ' + (brand.about ?? ''),
  'Audience: ' + (brand.audience ?? ''),
  'Voice: ' + (brand.voice ?? ''),
  '',
  'Write native content for each platform, not one caption copied six times:',
  '- instagram.caption: hook in the first line (it is cut after ~125 characters), short paragraphs, one clear call to action. Put NO hashtags in the caption. instagram.hashtags: at most 5 (Instagram allows only 5), mix 2 niche + 2 mid-size + 1 branded. alt_text: describe the image for screen readers.',
  '- threads.text: under 450 characters, conversational, ends with a question that invites replies. 0-1 hashtag.',
  '- x.text: under 250 characters, punchy, no links, 0-2 hashtags.',
  '- linkedin.commentary: professional, insight-first, short lines with blank lines between, 3 hashtags max at the end, under 1300 characters.',
  '- facebook.message: friendly, 1-3 short paragraphs, can include the link if one is given.',
  '- youtube.title: under 90 characters, searchable keywords first. description: 2-4 sentences plus keywords. tags: 5-12 search phrases.',
  'Use the trend brief only where it genuinely fits this post. Never invent facts, prices, results, client names or statistics that are not in the brief or the images.',
  'For platforms not in the target list, return empty strings and empty arrays.',
  brand.extraRules ? 'Extra rules: ' + brand.extraRules : ''
].join('\\n');

const b = post.brief;
const userText = [
  'Target platforms: ' + post.plan.ok.join(', '),
  'Instagram format: ' + b.instagramFormat + '; YouTube format: ' + b.youtubeFormat,
  'Niche: ' + (b.niche || (brand.niches ?? []).join(', ')),
  b.link ? 'Link: ' + b.link : 'No link provided.',
  'Media files: ' + post.media.map(m => m.name + ' (' + m.kind + ')').join(', '),
  vision.videos.length ? 'Videos are not shown to you; rely on the brief for what they contain.' : '',
  '',
  'POST BRIEF FROM THE TEAM:',
  b.context || '(empty)',
  '',
  'LATEST TREND BRIEF (' + (trends.savedAt ?? 'none yet') + '):',
  JSON.stringify({ summary: trends.summary, keywords: trends.keywords, hashtags: trends.hashtags, formats: trends.formats, avoid: trends.avoid }).slice(0, 6000)
].join('\\n');

return { json: {
  model: cfg.llm?.model ?? 'claude-opus-5-5',
  max_tokens: 8000,
  output_config: { effort: cfg.llm?.draftEffort ?? 'medium', format: { type: 'json_schema', schema: ${JSON.stringify(DRAFT_SCHEMA)} } },
  system,
  messages: [{ role: 'user', content: [ ...vision.blocks, { type: 'text', text: userText } ] }]
}};
`));
  const r = f.add(claudeRequest('Claude: write drafts', '={{ JSON.stringify($json) }}'));
  const p = f.add(code('Parse drafts', `
${READ_CLAUDE}
const drafts = JSON.parse(claudeText($json));
return { json: { id: $('One item per post').item.json.id, drafts } };
`));
  const sv = f.add(gw('Save drafts', 'POST', '/api/posts/{{ encodeURIComponent($json.id) }}/drafts', { json: '={{ JSON.stringify({ drafts: $json.drafts }) }}' }));
  const skip = f.add(noop('Already taken by another run'), [4 * 240, 200]);
  const fail = f.add(gw('Mark post failed', 'POST', "/api/posts/{{ encodeURIComponent($('One item per post').item.json.id) }}/status", {
    json: `={{ JSON.stringify({ to: 'failed', note: 'Claude error: ' + JSON.stringify($json.error ?? $json).slice(0, 500) }) }}`,
  }), [9 * 240, 200]);
  const m = f.add(manual(), [0, 180]);
  f.chain(t, c, l, s, k, v, tr, b, r, p, sv);
  f.link(m, c);
  f.link(k, skip, 1);
  f.link(r, fail, 1);
  return f;
}

// =====================================================================
// 3. Publisher — posts approved content to every platform
// =====================================================================
function publisher() {
  const f = new Flow('Mimi · 3 Publisher', 'mimiPublisher001');
  const Y = { ig: 0, fb: 520, th: 820, li: 1120, yt: 1520, x: 1820 };
  f.add(note(`## Mimi · Publisher\nEvery 5 minutes: takes APPROVED posts, asks the gateway for one job per platform, and runs each platform branch. Every branch ends in **Report result**, so the review page shows what worked and what failed.\n\nMedia is downloaded by Meta from your PUBLIC_BASE_URL (the tunnel). LinkedIn and YouTube receive the file directly from n8n.`, [-40, -420], [560, 260]));
  const t = f.add(schedule('Every 5 minutes', '*/5 * * * *'), [0, 300]);
  const c = f.add(gw('Load config', 'GET', '/api/config'), [240, 300]);
  const l = f.add(gw('List approved posts', 'GET', '/api/posts?status=approved'), [480, 300]);
  const s = f.add(code('One item per post', `return $input.first().json.posts.map(p => ({ json: { id: p.id } }));`, 'runOnceForAllItems'), [720, 300]);
  const k = f.add(gw('Claim post for publishing', 'POST', '/api/posts/{{ encodeURIComponent($json.id) }}/claim', { json: '={{ JSON.stringify({ from: "approved", to: "publishing" }) }}', onError: 'continueErrorOutput' }), [960, 300]);
  const skip = f.add(noop('Already being published'), [1200, 500]);
  const j = f.add(gw('Get publish jobs', 'GET', "/api/posts/{{ encodeURIComponent($('One item per post').item.json.id) }}/jobs"), [1200, 300]);
  const split = f.add(code('Split jobs', `return $input.all().flatMap((it, i) => it.json.jobs.map(j => ({ json: j, pairedItem: { item: i } })));`, 'runOnceForAllItems'), [1440, 300]);
  const route = f.add(sw('Route by platform', 6, `={{ ['instagram','facebook','threads','linkedin','youtube','x'].indexOf($json.platform) }}`), [1680, 300]);
  const m = f.add(manual(), [0, 480]);
  f.chain(t, c, l, s, k);
  f.link(m, c);
  f.link(k, j);
  f.link(k, skip, 1);
  f.chain(j, split, route);

  const X0 = 1960;
  const at = (i, y) => [X0 + i * 240, y];
  const report = f.add(gw('Report result', 'POST', '/api/posts/{{ encodeURIComponent($json.postId) }}/result', { json: '={{ JSON.stringify($json) }}' }), [X0 + 10 * 240, 900]);
  const fail = f.add(code('Format failure', `
const job = $('Split jobs').item.json;
const err = $json.error ?? $json;
const msg = (typeof err === 'string' ? err : [err.message, typeof err.description === 'string' ? err.description : ''].filter(Boolean).join(' | ')).slice(0, 1500);
return { json: { postId: job.postId, platform: job.platform, ok: false, error: msg.trim() } };
`), [X0 + 9 * 240, 1200]);
  f.link(fail, report);
  const ok = (name, platform, idExpr, pos) => {
    const n = f.add(code(name, `
const job = $('Split jobs').item.json;
return { json: { postId: job.postId, platform: '${platform}', ok: true, remoteId: String(${idExpr}) } };
`), pos);
    f.link(n, report);
    return n;
  };
  const E = { onError: 'continueErrorOutput' };
  const withFail = (node) => (f.link(node, fail, 1), node);

  // ---------------- Instagram (Graph API, Facebook Login, Page token) ----------------
  const igSplit = f.add(sw('IG: carousel?', 2, `={{ $json.kind === 'carousel' ? 1 : 0 }}`), at(0, Y.ig));
  f.link(route, igSplit, 0);
  const igPrep = f.add(code('IG: container body', `
const j = $json;
const body = { caption: j.caption };
if (j.kind === 'image') { body.image_url = j.url; if (j.altText) body.alt_text = j.altText; }
if (j.kind === 'reel') { body.media_type = 'REELS'; body.video_url = j.url; body.share_to_feed = true; }
if (j.kind === 'story') { body.media_type = 'STORIES'; if (j.isVideo) body.video_url = j.url; else body.image_url = j.url; delete body.caption; }
return { json: { body } };
`), at(1, Y.ig - 80));
  const igCreate = withFail(f.add(http('IG: create container', { method: 'POST', url: `={{ ${CFG}.endpoints.graph }}/{{ ${CFG}.meta.igUserId }}/media`, auth: 'meta', json: '={{ JSON.stringify($json.body) }}', ...E }), at(2, Y.ig - 80)));
  const igKids = f.add(code('IG: carousel children', `
// One output item per carousel child, each remembering which job it came from.
return $input.all().flatMap((it, i) => it.json.children.map(c => ({
  json: c.mediaType === 'VIDEO'
    ? { is_carousel_item: true, media_type: 'VIDEO', video_url: c.url }
    : { is_carousel_item: true, image_url: c.url },
  pairedItem: { item: i }
})));
`, 'runOnceForAllItems'), at(1, Y.ig + 140));
  const igKid = withFail(f.add(http('IG: create child', { method: 'POST', url: `={{ ${CFG}.endpoints.graph }}/{{ ${CFG}.meta.igUserId }}/media`, auth: 'meta', json: '={{ JSON.stringify($json) }}', ...E }), at(2, Y.ig + 140)));
  const igKidWait = f.add(wait('IG: let children process', '={{ 45 }}'), at(3, Y.ig + 140));
  const igParentBody = f.add(code('IG: carousel body', `
// Group the child container ids back into one carousel per post.
const groups = {};
$input.all().forEach((it, i) => {
  const job = $('Split jobs').itemMatching(i).json;
  const g = (groups[job.postId] ??= { job, ids: [], first: i });
  g.ids.push(it.json.id);
});
return Object.values(groups).map(g => ({
  json: { body: { media_type: 'CAROUSEL', children: g.ids.join(','), caption: g.job.caption } },
  pairedItem: { item: g.first }
}));
`, 'runOnceForAllItems'), at(4, Y.ig + 140));
  const igParent = withFail(f.add(http('IG: create carousel', { method: 'POST', url: `={{ ${CFG}.endpoints.graph }}/{{ ${CFG}.meta.igUserId }}/media`, auth: 'meta', json: '={{ JSON.stringify($json.body) }}', ...E }), at(5, Y.ig + 140)));
  const igWait = f.add(wait('IG: wait for processing', `={{ $('Split jobs').item.json.isVideo || $('Split jobs').item.json.kind === 'carousel' ? 30 : 10 }}`), at(6, Y.ig));
  const igStatus = withFail(f.add(http('IG: check status', { url: `={{ ${CFG}.endpoints.graph }}/{{ $json.id }}?fields=status_code,id`, auth: 'meta', ...E }), at(7, Y.ig)));
  const igDecide = f.add(code('IG: decide', `
const s = $json.status_code;
const attempt = $runIndex + 1;
if (s === 'FINISHED') return { json: { route: 0, id: $json.id } };
if ((s === 'IN_PROGRESS' || !s) && attempt < 10) return { json: { route: 1, id: $json.id } };
return { json: { route: 2, error: 'Instagram container status ' + s + ' after ' + attempt + ' checks (container ' + $json.id + ')' } };
`), at(8, Y.ig));
  const igRoute = f.add(sw('IG: ready?', 3, '={{ $json.route }}'), at(9, Y.ig));
  const igPub = withFail(f.add(http('IG: publish', { method: 'POST', url: `={{ ${CFG}.endpoints.graph }}/{{ ${CFG}.meta.igUserId }}/media_publish`, auth: 'meta', json: '={{ JSON.stringify({ creation_id: $json.id }) }}', ...E }), at(10, Y.ig)));
  const igOk = ok('IG: success', 'instagram', '$json.id', at(11, Y.ig));
  f.link(igSplit, igPrep, 0);
  f.link(igSplit, igKids, 1);
  f.chain(igPrep, igCreate, igWait);
  f.chain(igKids, igKid, igKidWait, igParentBody, igParent, igWait);
  f.chain(igWait, igStatus, igDecide, igRoute);
  f.link(igRoute, igPub, 0);
  f.link(igRoute, igWait, 1);
  f.link(igRoute, fail, 2);
  f.link(igPub, igOk);

  // ---------------- Facebook Page ----------------
  const fbPrep = f.add(code('FB: request', `
const j = $json;
const cfg = ${CFG};
const base = cfg.endpoints.graph + '/' + cfg.meta.pageId;
if (j.kind === 'video') return { json: { url: base + '/videos', body: { file_url: j.url, description: j.message } } };
if (j.kind === 'photo') return { json: { url: base + '/photos', body: { url: j.url, message: j.message } } };
const body = { message: j.message };
if (j.link) body.link = j.link;
return { json: { url: base + '/feed', body } };
`), at(0, Y.fb));
  const fbPost = withFail(f.add(http('FB: publish', { method: 'POST', url: '={{ $json.url }}', auth: 'meta', json: '={{ JSON.stringify($json.body) }}', timeout: 300000, ...E }), at(1, Y.fb)));
  const fbOk = ok('FB: success', 'facebook', '$json.post_id ?? $json.id', at(2, Y.fb));
  f.link(route, fbPrep, 1);
  f.chain(fbPrep, fbPost, fbOk);

  // ---------------- Threads ----------------
  const thPrep = f.add(code('Threads: container query', `
const j = $json;
const q = { media_type: j.mediaType };
if (j.text) q.text = j.text;
if (j.mediaType === 'IMAGE') q.image_url = j.url;
if (j.mediaType === 'VIDEO') q.video_url = j.url;
return { json: { q } };
`), at(0, Y.th));
  const thCreate = withFail(f.add(http('Threads: create container', { method: 'POST', url: `={{ ${CFG}.endpoints.threads }}/{{ ${CFG}.threads.userId }}/threads`, auth: 'threads', query: '={{ JSON.stringify($json.q) }}', ...E }), at(1, Y.th)));
  const thWait = f.add(wait('Threads: wait', `={{ $('Split jobs').item.json.mediaType === 'VIDEO' ? 60 : 30 }}`), at(2, Y.th));
  const thPub = withFail(f.add(http('Threads: publish', { method: 'POST', url: `={{ ${CFG}.endpoints.threads }}/{{ ${CFG}.threads.userId }}/threads_publish`, auth: 'threads', query: '={{ JSON.stringify({ creation_id: $json.id }) }}', ...E }), at(3, Y.th)));
  const thOk = ok('Threads: success', 'threads', '$json.id', at(4, Y.th));
  f.link(route, thPrep, 2);
  f.chain(thPrep, thCreate, thWait, thPub, thOk);

  // ---------------- LinkedIn (Posts API + Images API) ----------------
  const LI_HEADERS = { 'LinkedIn-Version': `={{ ${CFG}.linkedin.version }}`, 'X-Restli-Protocol-Version': '2.0.0' };
  const liSplit = f.add(sw('LI: has image?', 2, `={{ $json.kind === 'image' ? 1 : 0 }}`), at(0, Y.li));
  const liInit = withFail(f.add(http('LI: start image upload', { method: 'POST', url: `={{ ${CFG}.endpoints.linkedin }}/rest/images?action=initializeUpload`, auth: 'linkedin', headers: LI_HEADERS, json: `={{ JSON.stringify({ initializeUploadRequest: { owner: ${CFG}.linkedin.authorUrn } }) }}`, ...E }), at(1, Y.li + 140)));
  const liGet = withFail(f.add(http('LI: read image file', { url: "={{ $('Split jobs').item.json.fileUrl }}", auth: 'gateway', responseFile: true, ...E }), at(2, Y.li + 140)));
  const liPut = withFail(f.add(http('LI: upload image bytes', { method: 'PUT', url: "={{ $('LI: start image upload').item.json.value.uploadUrl }}", auth: 'linkedin', binaryField: 'data', timeout: 300000, ...E }), at(3, Y.li + 140)));
  const liBody = f.add(code('LI: post body', `
const job = $('Split jobs').item.json;
const cfg = ${CFG};
const body = {
  author: cfg.linkedin.authorUrn,
  commentary: job.commentary,
  visibility: 'PUBLIC',
  distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
  lifecycleState: 'PUBLISHED',
  isReshareDisabledByAuthor: false
};
if (job.kind === 'image') body.content = { media: { id: $('LI: start image upload').item.json.value.image, title: job.title } };
return { json: { body } };
`), at(4, Y.li));
  const liPost = withFail(f.add(http('LI: create post', { method: 'POST', url: `={{ ${CFG}.endpoints.linkedin }}/rest/posts`, auth: 'linkedin', headers: LI_HEADERS, json: '={{ JSON.stringify($json.body) }}', full: true, ...E }), at(5, Y.li)));
  const liOk = ok('LI: success', 'linkedin', "$json.headers['x-restli-id'] ?? $json.headers['x-linkedin-id'] ?? 'created'", at(6, Y.li));
  f.link(route, liSplit, 3);
  f.link(liSplit, liBody, 0);
  f.link(liSplit, liInit, 1);
  f.chain(liInit, liGet, liPut, liBody, liPost, liOk);

  // ---------------- YouTube (resumable upload) ----------------
  const ytInit = withFail(f.add(http('YT: start upload', {
    method: 'POST',
    url: `={{ ${CFG}.endpoints.youtubeUpload }}/videos?uploadType=resumable&part=snippet,status`,
    auth: 'youtube',
    headers: { 'X-Upload-Content-Type': "={{ $json.mime }}" },
    json: `={{ JSON.stringify({ snippet: { title: $json.title, description: $json.description, tags: $json.tags, categoryId: $json.categoryId }, status: { privacyStatus: $json.privacyStatus, selfDeclaredMadeForKids: false } }) }}`,
    full: true,
    ...E,
  }), at(0, Y.yt)));
  const ytGet = withFail(f.add(http('YT: read video file', { url: "={{ $('Split jobs').item.json.fileUrl }}", auth: 'gateway', responseFile: true, timeout: 600000, ...E }), at(1, Y.yt)));
  const ytPut = withFail(f.add(http('YT: upload video bytes', { method: 'PUT', url: "={{ $('YT: start upload').item.json.headers.location }}", auth: 'youtube', binaryField: 'data', timeout: 1800000, ...E }), at(2, Y.yt)));
  const ytOk = ok('YT: success', 'youtube', '$json.id', at(3, Y.yt));
  f.link(route, ytInit, 4);
  f.chain(ytInit, ytGet, ytPut, ytOk);

  // ---------------- X ----------------
  const xPost = withFail(f.add(http('X: post', { method: 'POST', url: `={{ ${CFG}.endpoints.x }}/2/tweets`, auth: 'x', json: '={{ JSON.stringify({ text: $json.text }) }}', ...E }), at(0, Y.x)));
  const xOk = ok('X: success', 'x', '$json.data.id', at(1, Y.x));
  f.link(route, xPost, 5);
  f.link(xPost, xOk);
  return f;
}

// =====================================================================
// 4. DM Auto-Reply — Instagram + Facebook Messenger
// =====================================================================
const DM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['reply', 'handoff', 'included_follow_invite', 'summary'],
  properties: {
    reply: { type: 'string' },
    handoff: { type: 'boolean', description: 'true when a human must take over' },
    included_follow_invite: { type: 'boolean' },
    summary: { type: 'string', description: 'One line: what the person wants' },
  },
};

function dmAutoReply() {
  const f = new Flow('Mimi · 4 DM Auto-Reply', 'mimiDmAutoReply1');
  f.add(note(`## Mimi · DM Auto-Reply (Instagram + Facebook)\nMeta → your tunnel → Mimi Gateway (checks Meta's signature) → this webhook.\n\nRules built in:\n- Replies only inside Meta's 24-hour window (people who messaged you first).\n- Says it is an AI assistant on first contact (Meta policy + honesty).\n- Invites people to follow **once** per 30 days, never repeatedly.\n- Max 5 auto replies per person per day.\n- Pricing, quotes, complaints or anything unsure → hands off to a human and stops replying to that person until you click Resume on the review page.\n\n**LinkedIn DMs are not possible**: LinkedIn's messaging API is for approved partners only.`, [-40, -460], [560, 400]));
  const wh = f.add({
    name: 'Meta DM webhook',
    type: 'n8n-nodes-base.webhook',
    typeVersion: 2,
    parameters: { httpMethod: 'POST', path: 'mimi-dm', authentication: 'headerAuth', responseMode: 'onReceived', options: {} },
    credentials: credBlock('webhook'),
    webhookId: 'mimi-dm-webhook',
  });
  const c = f.add(gw('Load config', 'GET', '/api/config'));
  const ex = f.add(code('Extract text messages', `
const cfg = ${CFG};
const body = $('Meta DM webhook').first().json.body ?? {};
const own = new Set([String(cfg.meta?.pageId ?? ''), String(cfg.meta?.igUserId ?? '')]);
const out = [];
for (const entry of body.entry ?? []) {
  for (const m of entry.messaging ?? []) {
    const msg = m.message;
    if (!msg || msg.is_echo || msg.is_deleted || !msg.text) continue;   // ignore our own replies, reactions, media-only
    if (own.has(String(m.sender?.id))) continue;
    out.push({ json: {
      platform: body.object === 'instagram' ? 'instagram' : 'facebook',
      userId: String(m.sender.id),
      text: String(msg.text).slice(0, 2000),
      mid: msg.mid
    }});
  }
}
return out;
`, 'runOnceForAllItems'));
  const chk = f.add(gw('May Mimi reply?', 'POST', '/api/dm/check', { json: '={{ JSON.stringify({ platform: $json.platform, userId: $json.userId }) }}' }));
  const route = f.add(sw('Reply allowed?', 2, '={{ $json.replyAllowed ? 0 : 1 }}'));
  const skip = f.add(noop('Skip: limit reached or human handling'), [5 * 240, 200]);
  const prompt = f.add(code('Build reply prompt', `
const cfg = ${CFG};
const m = $('Extract text messages').item.json;
const rules = $json;
const brand = cfg.brand ?? {};
const dm = cfg.dm ?? {};
const system = [
  'You are Mimi, the AI assistant of ' + (brand.name ?? 'Alphacentauric') + ', replying to a direct message on ' + m.platform + '.',
  'About the company: ' + (brand.about ?? ''),
  'FAQ and facts you may use (do not go beyond them):',
  dm.knowledge ?? '',
  '',
  'Rules:',
  '- Reply in the language the person wrote in. Warm, short (max 3 sentences, under 600 characters), no hashtags.',
  rules.isFirstContact ? '- This is the first message: start by saying you are Mimi, ' + (brand.name ?? 'Alphacentauric') + "'s AI assistant." : '- You have talked before; do not re-introduce yourself.',
  rules.ctaAllowed ? '- If it fits naturally, invite them once to follow ' + (dm.followHandle ?? 'our page') + ' for regular updates. Never pressure. Set included_follow_invite accordingly.' : '- Do NOT ask them to follow; they were already invited.',
  '- Never quote prices, timelines, discounts or make promises. For pricing, a project request, a complaint, a refund, anything personal or anything you are unsure about: say a human from the team will reply soon (' + (dm.handoffContact ?? '') + ') and set handoff=true.',
  '- If the message is spam or abusive, reply politely in one sentence and set handoff=true.'
].join('\\n');
return { json: {
  model: cfg.llm?.dmModel ?? cfg.llm?.model ?? 'claude-opus-5-5',
  max_tokens: 2000,
  output_config: { effort: cfg.llm?.dmEffort ?? 'low', format: { type: 'json_schema', schema: ${JSON.stringify(DM_SCHEMA)} } },
  system,
  messages: [{ role: 'user', content: m.text }]
}};
`));
  const r = f.add(claudeRequest('Claude: write reply', '={{ JSON.stringify($json) }}'));
  const parse = f.add(code('Parse reply', `
${READ_CLAUDE}
const out = JSON.parse(claudeText($json));
let reply = out.reply.trim();
while (Buffer.byteLength(reply, 'utf8') > 950) reply = reply.slice(0, -10).trimEnd() + '…';   // Instagram limit is 1000 bytes
const m = $('Extract text messages').item.json;
return { json: { ...m, reply, handoff: out.handoff, sentCta: out.included_follow_invite, summary: out.summary } };
`));
  const send = f.add(http('Send reply', {
    method: 'POST',
    url: `={{ ${CFG}.endpoints.graph }}/{{ ${CFG}.meta.pageId }}/messages`,
    auth: 'meta',
    json: `={{ JSON.stringify({ recipient: { id: $json.userId }, messaging_type: 'RESPONSE', message: { text: $json.reply } }) }}`,
  }));
  const log = f.add(gw('Log conversation', 'POST', '/api/dm/log', {
    json: "={{ JSON.stringify({ platform: $('Parse reply').item.json.platform, userId: $('Parse reply').item.json.userId, sentCta: $('Parse reply').item.json.sentCta, handoff: $('Parse reply').item.json.handoff, summary: $('Parse reply').item.json.summary }) }}",
  }));
  const fail = f.add(code('Claude failed', `throw new Error('DM reply failed: ' + JSON.stringify($json.error ?? $json).slice(0, 800));`), [7 * 240, 200]);
  f.chain(wh, c, ex, chk, route, prompt, r, parse, send, log);
  f.link(route, skip, 1);
  f.link(r, fail, 1);
  return f;
}

// =====================================================================
// 5. Connection check — tests every account without posting anything
// =====================================================================
function connectionCheck() {
  const f = new Flow('Mimi · 0 Connection check', 'mimiConnCheck001');
  f.add(note(`## Mimi · Connection check\nRun this after adding or renewing a credential. It only READS (your Page name, Instagram username, LinkedIn member id, YouTube channel, Claude model list). Nothing is posted.\n\nFrom a terminal: \`./scripts/check-connections.sh\`. It prints the result and fills \`linkedin.authorUrn\` in the config for you.`, [-40, -340], [520, 240]));
  const m = f.add(manual());
  const c = f.add(gw('Load config', 'GET', '/api/config'));
  const check = (name, opts) => {
    const n = http(name, { ...opts, onError: 'continueRegularOutput' });
    n.retryOnFail = false;
    return f.add(n);
  };
  const a = check('Check Claude', { url: `={{ ${CFG}.endpoints.anthropic }}/v1/models?limit=1`, auth: 'anthropic', headers: { 'anthropic-version': '2023-06-01' } });
  const fb = check('Check Facebook Page', { url: `={{ ${CFG}.endpoints.graph }}/{{ ${CFG}.meta.pageId }}?fields=id,name`, auth: 'meta' });
  const ig = check('Check Instagram', { url: `={{ ${CFG}.endpoints.graph }}/{{ ${CFG}.meta.igUserId }}?fields=id,username`, auth: 'meta' });
  const li = check('Check LinkedIn', { url: `={{ ${CFG}.endpoints.linkedin }}/v2/userinfo`, auth: 'linkedin' });
  const yt = check('Check YouTube', { url: `={{ ${CFG}.endpoints.youtubeUpload.replace('/upload', '') }}/channels?part=snippet&mine=true`, auth: 'youtube' });
  const sum = f.add(code('Summary', `
const cfg = ${CFG};
const unset = (v) => !v || /YOUR_/.test(String(v));
const read = (node) => { try { return $(node).first().json; } catch (e) { return { error: { message: 'did not run' } }; } };
// Turn n8n's error into the platform's own message, e.g. 400 - "{\"error\":{\"message\":\"...\"}}" -> "400: ..."
const why = (j) => {
  const e = j.error; if (!e) return '';
  let text = typeof e === 'string' ? e : [e.message, typeof e.description === 'string' ? e.description : ''].filter(Boolean).join(' | ');
  const m = /^([0-9]{3}) - (.*)$/s.exec(text);
  if (m) { try { let b = JSON.parse(m[2]); if (typeof b === 'string') b = JSON.parse(b); const inner = b.error?.message ?? b.error_description ?? b.message ?? b.error; text = m[1] + ': ' + (typeof inner === 'string' ? inner : JSON.stringify(inner)); } catch (err) {} }
  return text.slice(0, 220);
};
const NOT_SIGNED_IN = /Unable to sign without access token|no access token/i;
const row = (account, node, ok, needs, fix) => {
  if (needs) return { account, ok: false, detail: needs };
  const j = read(node);
  if (!j.error) return { account, ok: true, detail: ok(j) };
  const detail = why(j);
  return { account, ok: false, detail: NOT_SIGNED_IN.test(detail) ? fix.signIn : detail + (fix.hint ? '. ' + fix.hint : '') };
};
const OAUTH = (cred) => ({ signIn: 'not connected yet: in n8n open the credential "' + cred + '" and click Connect my account', hint: 'If it worked before, the sign-in expired: click Connect my account again' });
const META = { hint: 'Run ./scripts/connect-meta.sh to (re)connect' };
const report = [
  row('Claude (Anthropic)', 'Check Claude', (j) => 'key works', null, { hint: 'Paste a valid key into the n8n credential "Anthropic API Key"' }),
  row('Facebook Page', 'Check Facebook Page', (j) => j.name + ' (' + j.id + ')', unset(cfg.meta?.pageId) ? 'not connected yet: run ./scripts/connect-meta.sh' : null, META),
  row('Instagram', 'Check Instagram', (j) => '@' + j.username + ' (' + j.id + ')', unset(cfg.meta?.igUserId) ? 'not connected yet: link Instagram to your Facebook Page, then run ./scripts/connect-meta.sh' : null, META),
  row('LinkedIn', 'Check LinkedIn', (j) => (j.name ?? 'member') + ' (urn:li:person:' + j.sub + ')', null, OAUTH('LinkedIn account')),
  row('YouTube', 'Check YouTube', (j) => j.items?.length ? j.items[0].snippet.title + ' (' + j.items[0].id + ')' : 'connected, but this Google account has no YouTube channel', null, OAUTH('YouTube account')),
];
const li = read('Check LinkedIn');
const result = { report, linkedinSub: li.error ? null : li.sub ?? null };
// The terminal script finds this marker in the run output.
return [{ json: { ...result, marker: 'MIMICHECK' + Buffer.from(JSON.stringify(result)).toString('base64') + 'END' } }];
`, 'runOnceForAllItems'));
  f.chain(m, c, a, fb, ig, li, yt, sum);
  return f;
}

fs.mkdirSync(outDir, { recursive: true });
for (const [file, flow] of [
  ['01-trend-radar.json', trendRadar()],
  ['02-draft-writer.json', draftWriter()],
  ['03-publisher.json', publisher()],
  ['04-dm-auto-reply.json', dmAutoReply()],
  ['05-connection-check.json', connectionCheck()],
]) {
  fs.writeFileSync(path.join(outDir, file), JSON.stringify(flow.toJSON(), null, 2) + '\n');
  console.log(`wrote workflows/${file} (${flow.nodes.length} nodes)`);
}

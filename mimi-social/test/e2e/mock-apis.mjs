// Fake Anthropic / Meta / Threads / LinkedIn / X / YouTube endpoints for the
// end-to-end test. Records every call to /calls so the test can assert on them.
// It also downloads every public media URL Meta would fetch, to prove the
// gateway serves approved media over the "public" port.
import http from 'node:http';

const calls = [];
let seq = 1;
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
};

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks);
}

async function probe(url) {
  if (!url) return null;
  const r = await fetch(url);
  return { url, status: r.status, bytes: (await r.arrayBuffer()).byteLength };
}

function claude(body) {
  const schema = body.output_config?.format?.schema;
  const text = (obj) => ({ id: 'msg_' + seq++, type: 'message', role: 'assistant', model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] });
  if (body.tools?.some((t) => t.name === 'web_search')) {
    const r = text('Here is the brief.\n```json\n' + JSON.stringify({ summary: 'AI agents for SMBs are trending.', topics: [{ topic: 'AI receptionists', why_now: 'launches', source: 'https://example.com' }], keywords: ['ai agent'], hashtags: { instagram: ['aiagents'] }, formats: ['carousel'], avoid: [] }) + '\n```');
    r.content.unshift({ type: 'web_search_tool_result', tool_use_id: 'x', content: [{ type: 'web_search_result', url: 'https://example.com', title: 'Example' }] });
    return r;
  }
  if (schema?.properties?.strategy_note) {
    const hasImage = body.messages[0].content.some((b) => b.type === 'image');
    const forceError = JSON.stringify(body.messages).includes('FORCE_FB_ERROR');
    return text({
      strategy_note: `Used the AI agents trend. image_seen=${hasImage}`,
      keywords: ['crm template'],
      instagram: { caption: 'Your CRM, ready today. #crm', hashtags: ['crm', 'saas', 'smallbusiness', 'nocode', 'alphacentauric', 'extra'], alt_text: 'Dashboard screenshot' },
      facebook: { message: forceError ? 'FORCE_FB_ERROR' : 'Launching our CRM kit.' },
      threads: { text: 'What does your CRM still not do for you?' },
      linkedin: { commentary: 'We shipped a CRM template.\n\n#crm #saas #ai' },
      youtube: { title: 'CRM template in 60s', description: 'Quick tour', tags: ['crm template'] },
      x: { text: 'Our CRM kit is live https://alphacentauric.com #crm' },
    });
  }
  if (schema?.properties?.handoff) {
    const msg = body.messages[0].content;
    const handoff = /price|quote/i.test(msg);
    return text({ reply: handoff ? "Hi, I'm Mimi, Alphacentauric's AI assistant. A human from our team will reply soon." : "Hi, I'm Mimi, Alphacentauric's AI assistant! Follow @alphacentauric for updates.", handoff, included_follow_invite: !handoff, summary: msg.slice(0, 50) });
  }
  return text('?');
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://mock');
    const raw = await readBody(req);
    const ct = req.headers['content-type'] ?? '';
    const body = ct.includes('json') && raw.length ? JSON.parse(raw.toString()) : null;
    const call = { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body, bytes: raw.length };
    if (url.pathname === '/calls') return send(res, 200, calls);
    if (url.pathname === '/reset') { calls.length = 0; return send(res, 200, { ok: true }); }
    calls.push(call);
    const p = url.pathname;

    // ---- Anthropic
    if (p === '/anthropic/v1/messages') {
      if (req.headers['x-api-key'] !== 'test-anthropic-key') return send(res, 401, { type: 'error', error: { type: 'authentication_error', message: 'bad key' } });
      return send(res, 200, claude(body));
    }

    // ---- Meta Graph
    if (p.startsWith('/graph/')) {
      if (url.searchParams.get('access_token') !== 'test-page-token') return send(res, 400, { error: { message: 'Invalid OAuth access token', code: 190 } });
      if (/\/media$/.test(p) && req.method === 'POST') {
        call.probe = await probe(body.image_url ?? body.video_url);
        if (call.probe && call.probe.status !== 200) return send(res, 400, { error: { message: 'Media URL not reachable', code: 9004 } });
        return send(res, 200, { id: 'igc_' + seq++ });
      }
      if (/\/media_publish$/.test(p)) return send(res, 200, { id: 'igm_' + seq++ });
      if (/\/(photos|videos|feed)$/.test(p)) {
        if (body.message === 'FORCE_FB_ERROR') return send(res, 400, { error: { message: '(#200) The user hasn\'t authorized the application to perform this action', code: 200 } });
        call.probe = await probe(body.url ?? body.file_url);
        return send(res, 200, { id: 'fbp_' + seq, post_id: 'page_' + seq++ });
      }
      if (/\/messages$/.test(p)) return send(res, 200, { recipient_id: body.recipient.id, message_id: 'm_' + seq++ });
      const container = p.match(/\/graph\/(igc_\d+)$/);
      if (container) return send(res, 200, { id: container[1], status_code: 'FINISHED' });
      return send(res, 404, { error: { message: 'unknown graph path ' + p } });
    }

    // ---- Threads
    if (p.startsWith('/threads/')) {
      if (url.searchParams.get('access_token') !== 'test-threads-token') return send(res, 400, { error: { message: 'bad token' } });
      if (/\/threads$/.test(p)) {
        call.probe = await probe(url.searchParams.get('image_url') ?? url.searchParams.get('video_url'));
        return send(res, 200, { id: 'thc_' + seq++ });
      }
      if (/\/threads_publish$/.test(p)) return send(res, 200, { id: 'thm_' + seq++ });
    }

    // ---- LinkedIn
    if (p.startsWith('/linkedin/')) {
      if (req.headers.authorization !== 'Bearer test-linkedin-token') return send(res, 401, { message: 'no auth' });
      if (p === '/linkedin/rest/images') return send(res, 200, { value: { uploadUrl: 'http://mock:9000/linkedin/upload/1', image: 'urn:li:image:TEST1' } });
      if (p.startsWith('/linkedin/upload/')) return send(res, 201, '');
      if (p === '/linkedin/rest/posts') return send(res, 201, '', { 'x-restli-id': 'urn:li:share:' + seq++ });
    }

    // ---- X
    if (p === '/x/2/tweets') {
      if (req.headers.authorization !== 'Bearer test-x-token') return send(res, 401, { title: 'Unauthorized' });
      return send(res, 201, { data: { id: 'tw_' + seq++, text: body.text } });
    }

    // ---- YouTube resumable upload
    if (p === '/youtube/videos' && req.method === 'POST') {
      if (req.headers.authorization !== 'Bearer test-youtube-token') return send(res, 401, { error: 'no auth' });
      return send(res, 200, '', { location: 'http://mock:9000/youtube/session/abc' });
    }
    if (p === '/youtube/session/abc' && req.method === 'PUT') return send(res, 200, { id: 'yt_' + seq++, status: { uploadStatus: 'uploaded' } });

    send(res, 404, { error: 'mock has no route for ' + req.method + ' ' + p });
  })
  .listen(9000, () => console.log('mock apis on :9000'));

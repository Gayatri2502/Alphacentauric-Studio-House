// Fake Ollama / Meta / Threads / LinkedIn / X / YouTube endpoints for the
// end-to-end test. Records every call to /calls so the test can assert on them.
// It also downloads every public media URL Meta would fetch, to prove the
// gateway serves approved media over the "public" port.
import http from 'node:http';

const calls = [];

// Canned, realistic copy for the visual demo. Real runs get this text from the local Ollama model.
const DEMO_COPY = [
  {
    key: 'Freelance. tracker',
    drafts: {
      strategy_note: 'Trend brief shows freelancers searching for simple invoice + time tracking without subscriptions, so the hook leads with "no monthly fee" and the carousel walks through the dashboard.',
      keywords: ['freelance invoice tracker', 'time tracking template', 'expense tracker for freelancers'],
      instagram: { caption: 'Stop paying monthly for a spreadsheet with a logo.\n\nFreelance. tracks invoices, expenses and hours in one dashboard, runs in your browser and keeps data on your device.\n\nSwipe to see the dashboard, then tap the link in bio to get the template.', hashtags: ['freelancetools', 'invoicetracker', 'smallbusinesstools', 'reacttemplate', 'alphacentauric'], alt_text: 'Dark dashboard showing monthly income, unpaid invoices and an expense chart' },
      facebook: { message: 'New from Alphacentauric: Freelance., a ready-to-use tracker for invoices, expenses and hours.\n\nNo subscription, no sign-up, your data stays in your browser. Built with React so developers can customise it.' },
      threads: { text: 'Freelancers: what do you still track in a spreadsheet that you wish just worked? We built Freelance. for invoices, expenses and hours in one place. Curious what we missed.' },
      linkedin: { commentary: 'Most freelancers we talk to juggle three tools for invoices, expenses and time.\n\nWe packaged our internal tracker as a template: Freelance.\n\n- One dashboard for income, unpaid invoices and expenses\n- Exports to CSV, Excel and PDF\n- Runs locally, no account needed\n\nIf you build tools for clients, it is also a clean React starting point.\n\n#freelancing #productivity #react' },
      youtube: { title: 'Freelance invoice + expense tracker template (React) in 45 seconds', description: 'A quick tour of Freelance., a ready-to-use tracker for invoices, expenses and hours.', tags: ['freelance tracker', 'invoice template', 'react dashboard'] },
      x: { text: 'Freelancers: one dashboard for invoices, expenses and hours. No subscription, data stays in your browser. Freelance. by Alphacentauric is live. #freelance' },
    },
  },
  {
    key: 'vertical walkthrough',
    drafts: {
      strategy_note: 'Short vertical walkthroughs are the format the trend brief flagged for tool demos, so the reel and the Short share one hook in the first 2 seconds.',
      keywords: ['dashboard walkthrough', 'freelance tools 2026'],
      instagram: { caption: 'Your whole freelance month in 6 seconds.\n\nInvoices, expenses and hours in one view. Save this for your next client month-end.', hashtags: ['freelancelife', 'dashboarddesign', 'productivitytools', 'smallbusiness', 'alphacentauric'], alt_text: 'Scrolling view of the Freelance. dashboard' },
      facebook: { message: 'A 6-second tour of the Freelance. dashboard: income, unpaid invoices and expenses in one view.' },
      threads: { text: 'Six seconds, one dashboard, every invoice. Would you use this or stick with spreadsheets?' },
      linkedin: { commentary: 'Six-second tour of our freelance dashboard template.\n\n#freelancing #productivity #saas' },
      youtube: { title: 'Freelance dashboard tour in 6 seconds', description: 'Invoices, expenses and hours in one dashboard. Template by Alphacentauric.', tags: ['freelance dashboard', 'invoice tracker', 'react template'] },
      x: { text: 'Six seconds. One dashboard. Every invoice, expense and hour. #buildinpublic' },
    },
  },
  {
    key: 'late invoices',
    drafts: {
      strategy_note: 'Practical tips perform well in the trend brief for small-business audiences; no product pitch, just one actionable habit.',
      keywords: ['late invoices', 'get paid faster'],
      instagram: { caption: '', hashtags: [], alt_text: '' },
      facebook: { message: 'Freelancer tip: send the invoice the same day you deliver, with the due date in the email subject. Clients pay what is easy to find.' },
      threads: { text: 'Small habit, big cash-flow change: send the invoice the same day you deliver, and put the due date in the subject line. What is your trick for late payers?' },
      linkedin: { commentary: 'The simplest fix for late invoices we have seen:\n\nSend it the same day you deliver, and put the due date in the subject line.\n\nClients pay what is easy to find.\n\n#freelancing #cashflow #smallbusiness' },
      youtube: { title: '', description: '', tags: [] },
      x: { text: 'Late invoices? Send them the day you deliver and put the due date in the subject line. Clients pay what is easy to find. #freelance' },
    },
  },
];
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

// Fake local Ollama /api/chat: answers by the JSON schema in "format".
function ollama(body) {
  const schema = body.format;
  const text = (obj) => ({ model: body.model, created_at: new Date().toISOString(), done: true, message: { role: 'assistant', content: typeof obj === 'string' ? obj : JSON.stringify(obj) } });
  const all = JSON.stringify(body.messages);
  if (schema?.properties?.topics) {
    return text({ summary: all.includes('example.com/trend') ? 'AI agents for SMBs are trending.' : 'No sources.', topics: [{ topic: 'AI receptionists', why_now: 'launches', source: 'https://example.com/trend' }], keywords: ['ai agent'], hashtags: { instagram: ['aiagents'] }, formats: ['carousel'], avoid: [] });
  }
  if (schema?.properties?.strategy_note) {
    const user = body.messages.find((m) => m.role === 'user');
    const hasImage = Array.isArray(user?.images) && user.images.length > 0;
    const demo = DEMO_COPY.find((d) => all.includes(d.key));
    if (demo) return text({ ...demo.drafts, strategy_note: demo.drafts.strategy_note + (hasImage ? ' (Mimi received the photos.)' : '') });
    const forceError = all.includes('FORCE_FB_ERROR');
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
    const msg = body.messages.find((m) => m.role === 'user').content;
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

    // ---- Ollama (local chat, no key) and Ollama web search (Bearer key)
    if (p === '/ollama/api/chat') return send(res, 200, ollama(body));
    if (p === '/ollama/api/web_search') {
      if (req.headers.authorization !== 'Bearer test-ollama-key') return send(res, 401, { error: 'unauthorized' });
      return send(res, 200, { results: [{ title: 'Trend', url: 'https://example.com/trend', content: 'AI receptionists are trending for ' + body.query }] });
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

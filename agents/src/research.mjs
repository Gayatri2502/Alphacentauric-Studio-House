// Momo's prospect research helpers: robots.txt checks, public contact extraction,
// optional SearXNG search, and the JSON schema the AI's analysis must match.
// Zero dependencies (Node 22 fetch + crypto).
import crypto from 'node:crypto';

export const USER_AGENT = 'AlphacentauricResearchBot/1.0 (+https://alphacentauric.com)';

// ---------- robots.txt ----------
// Returns the Disallow/Allow rules that apply to us (our own group, else "*").
export function parseRobots(text, agent = 'alphacentauricresearchbot') {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (key === 'disallow' || key === 'allow') current.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && agent.includes(a)));
  const chosen = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules).filter((r) => r.path !== '' || !r.allow);
}

const ruleRegex = (p) => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);

export function robotsAllows(rules, pathname) {
  let best = null;
  for (const r of rules) {
    if (r.path === '') continue; // "Disallow:" with no path allows everything
    if (!ruleRegex(r.path).test(pathname)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

// Caches one robots.txt per host. Unreachable robots.txt (404, network) = allowed,
// as the robots standard (RFC 9309) says; a 401/403 or 5xx = treat the whole site as off-limits.
export function robotsChecker({ fetchImpl = fetch } = {}) {
  const cache = new Map();
  async function rulesFor(origin) {
    if (cache.has(origin)) return cache.get(origin);
    let rules = [];
    try {
      const res = await fetchImpl(`${origin}/robots.txt`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(10_000), redirect: 'follow' });
      if (res.status === 401 || res.status === 403 || res.status >= 500) rules = [{ allow: false, path: '/' }];
      else if (res.ok) rules = parseRobots(await res.text());
    } catch { rules = []; }
    cache.set(origin, rules);
    return rules;
  }
  return {
    async allowed(url) {
      let u;
      try { u = new URL(url); } catch { return false; }
      return robotsAllows(await rulesFor(u.origin), u.pathname + u.search);
    },
  };
}

// ---------- public contact details ----------
const SOCIAL_HOSTS = {
  facebook: /(?:^|\.)facebook\.com$/, instagram: /(?:^|\.)instagram\.com$/, x: /(?:^|\.)(?:twitter|x)\.com$/,
  youtube: /(?:^|\.)youtube\.com$/, tiktok: /(?:^|\.)tiktok\.com$/,
};

export function socialLinks(links = []) {
  const out = {};
  for (const l of links) {
    let u;
    try { u = new URL(l); } catch { continue; }
    const host = u.hostname.replace(/^www\./, '');
    for (const [name, re] of Object.entries(SOCIAL_HOSTS)) {
      if (!out[name] && re.test(host) && u.pathname.length > 1 && !/\/(sharer|share|intent|plugins)/.test(u.pathname)) out[name] = `https://${host}${u.pathname}`.slice(0, 300);
    }
  }
  return out;
}

// First phone number that looks like a real US/UK business line.
export function findPhone(text) {
  const m = String(text ?? '').match(/(?:\+1[\s.-]?)?\(?\b[2-9]\d{2}\)?[\s.-]\d{3}[\s.-]\d{4}\b|\+44\s?\d{2,4}\s?\d{3,4}\s?\d{3,4}|\b0\d{2,4}\s\d{3,4}\s\d{3,4}\b/);
  return m ? m[0].trim().slice(0, 50) : null;
}

export const contentHash = (text) => crypto.createHash('sha256').update(String(text ?? '')).digest('hex');

// ---------- SearXNG (optional, self-hosted on the Mac) ----------
// Needs "json" in search.formats of SearXNG's settings.yml.
export function searxng({ baseUrl, fetchImpl = fetch }) {
  const base = String(baseUrl ?? '').replace(/\/+$/, '');
  return {
    enabled: Boolean(base),
    async search(query, maxResults = 8) {
      const res = await fetchImpl(`${base}/search?format=json&q=${encodeURIComponent(query)}`, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`SearXNG returned HTTP ${res.status}`);
      const data = await res.json();
      return (data?.results ?? []).slice(0, maxResults).map((r) => ({ url: r.url, title: r.title ?? '', content: r.content ?? '' }));
    },
  };
}

// ---------- direct page reader (free; used instead of Ollama web fetch) ----------
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
  return ENTITIES[e.toLowerCase()] ?? m;
});

// Turns an HTML page into { title, content (plain text), links (absolute URLs) }.
export function htmlToPage(html, baseUrl) {
  const src = String(html ?? '');
  const title = decode((src.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim()).slice(0, 300);
  const links = [];
  for (const m of src.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"'#]+)["']/gi)) {
    try { const u = new URL(decode(m[1].trim()), baseUrl); if (/^https?:$/.test(u.protocol)) links.push(u.href); } catch {}
  }
  const content = decode(src
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<a\b[^>]*?href\s*=\s*["']mailto:([^"'?]+)[^>]*>/gi, ' $1 ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/header|\/footer)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\f\v\r]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{2,}/g, '\n').trim();
  return { title, content: content.slice(0, 20_000), links: [...new Set(links)].slice(0, 300) };
}

// Fetches a public page with our own User-Agent (callers check robots.txt first).
// HTML only, 2 MB cap, 20 s timeout. Throws on HTTP errors so the caller can skip the page.
export function pageReader({ fetchImpl = fetch, maxBytes = 2_000_000 } = {}) {
  return {
    async fetchPage(url) {
      const res = await fetchImpl(url, { headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml' }, redirect: 'follow', signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const type = res.headers.get('content-type') ?? '';
      if (type && !/html|xml/i.test(type)) throw new Error(`not an HTML page (${type})`);
      const text = (await res.text()).slice(0, maxBytes);
      return { ...htmlToPage(text, res.url || url), status: res.status };
    },
  };
}

// ---------- the AI's analysis of one prospect ----------
export const SERVICES = [
  'ai_agent', 'automation', 'web_app', 'website', 'crm_erp_dashboard', 'booking_system', 'ecommerce', 'mobile_app', 'seo_content',
];
const PRIORITIES = ['hot', 'warm', 'cold', 'spam'];
const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const str = (v, max) => typeof v === 'string' && v.length <= max;

// Hand-written schema check (no zod/pydantic: the agents have zero dependencies).
export function validateResearch(v) {
  if (!v || typeof v !== 'object') return 'not an object';
  if (typeof v.company !== 'string' || !v.company.trim()) return 'company missing';
  if (typeof v.is_business !== 'boolean') return 'is_business must be true or false';
  if (typeof v.is_sole_trader !== 'boolean') return 'is_sole_trader must be true or false';
  for (const k of ['category', 'industry', 'city', 'region', 'country']) if (v[k] != null && !str(v[k], 100)) return `${k} must be a short string`;
  if (!Array.isArray(v.problems) || v.problems.length > 6 || v.problems.some((p) => !str(p, 200) || !p.trim())) return 'problems must be a list of up to 6 short strings';
  if (!Array.isArray(v.potential_services) || v.potential_services.some((s) => !SERVICES.includes(s))) return `potential_services must only use: ${SERVICES.join(', ')}`;
  if (!str(v.summary, 2000) || !v.summary.trim()) return 'summary missing';
  const b = v.breakdown;
  if (!b || !['fit', 'budget', 'need', 'reachability'].every((k) => isInt(b[k], 0, 25))) return 'breakdown needs fit, budget, need, reachability as integers 0-25';
  if (!PRIORITIES.includes(v.priority)) return `priority must be one of ${PRIORITIES.join(', ')}`;
  return null;
}

export const fitScore = (b) => b.fit + b.budget + b.need + b.reachability;

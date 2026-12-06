// Used by scripts/connect-meta.sh. Talks to you on stderr; prints only the n8n credential on stdout.
import fs from 'node:fs';
import readline from 'node:readline';

const say = (s = '') => process.stderr.write(s + '\n');
const stop = (s) => { say('\n' + s); process.exit(1); };
const { META_APP_ID: appId, META_APP_SECRET_IN: appSecret, META_USER_TOKEN: userToken } = process.env;
const configFile = process.env.MIMI_CONFIG || 'config/mimi.config.json';
const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
const graph = (process.env.GRAPH_BASE || config.endpoints?.graph || 'https://graph.facebook.com/v26.0').replace(/\/$/, '');

// Without these, Mimi cannot post or answer DMs on that platform.
const NEEDED = {
  'Facebook posts': ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts'],
  'Instagram posts': ['instagram_basic', 'instagram_content_publish', 'pages_read_engagement'],
  'Facebook DMs': ['pages_messaging', 'pages_manage_metadata'],
  'Instagram DMs': ['instagram_manage_messages'],
};

async function get(path, params) {
  const url = new URL(graph + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.error) {
    const e = body.error ?? {};
    const err = new Error(`${e.message ?? 'HTTP ' + res.status}${e.code ? ` (code ${e.code})` : ''}`);
    err.code = e.code;
    throw err;
  }
  return body;
}

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  return new Promise((resolve) => rl.question(question, (a) => { rl.close(); resolve(a.trim()); }));
}

say('\nExchanging your token for a long-lived one...');
let longToken;
try {
  ({ access_token: longToken } = await get('/oauth/access_token', {
    grant_type: 'fb_exchange_token', client_id: appId, client_secret: appSecret, fb_exchange_token: userToken,
  }));
} catch (e) {
  stop(`Meta refused the exchange: ${e.message}\nCheck that the App ID and secret are from the same app you picked in Graph API Explorer, and that the token is fresh (they last about an hour).`);
}

const { data: pages = [] } = await get('/me/accounts', {
  access_token: longToken, limit: '100', fields: 'id,name,access_token,instagram_business_account{id,username}',
}).catch((e) => stop(`Could not list your Pages: ${e.message}`));
if (!pages.length) {
  stop('This token sees no Facebook Page. In Graph API Explorer, add the permission pages_show_list, click Generate Access Token, and tick your Page in the Meta pop-up. You must be an admin of the Page. If the Page belongs to a business portfolio, also add business_management.');
}

let page = pages.find((p) => p.id === process.env.META_PAGE_ID);
if (!page && pages.length === 1) page = pages[0];
if (!page) {
  say('\nYour Pages:');
  pages.forEach((p, i) => say(`  ${i + 1}. ${p.name}${p.instagram_business_account ? `  (Instagram @${p.instagram_business_account.username ?? p.instagram_business_account.id})` : '  (no Instagram linked)'}`));
  const n = Number(await ask(`Which Page should Mimi use? Type 1-${pages.length}: `));
  page = pages[n - 1] ?? stop('No Page chosen.');
}
const ig = page.instagram_business_account;
say(`\nPage:      ${page.name} (${page.id})`);
say(ig ? `Instagram: @${ig.username ?? '?'} (${ig.id})` : 'Instagram: none linked to this Page. Link your Instagram professional account to the Page (Instagram app > Settings > Business tools > Connect a Facebook Page), then run this again.');

// Ask Meta what the Page token can do and whether it expires.
let info = {};
try {
  ({ data: info } = await get('/debug_token', { input_token: page.access_token, access_token: `${appId}|${appSecret}` }));
} catch (e) { say(`(Could not inspect the token: ${e.message})`); }
const scopes = new Set(info.scopes ?? []);
if (info.scopes) {
  say(`Token:     ${info.expires_at === 0 ? 'does not expire' : 'expires ' + new Date(info.expires_at * 1000).toISOString().slice(0, 10)}`);
  for (const [what, need] of Object.entries(NEEDED)) {
    const missing = need.filter((s) => !scopes.has(s));
    say(`  ${missing.length ? '✗' : '✓'} ${what}${missing.length ? `: missing ${missing.join(', ')}` : ''}`);
  }
  if (Object.values(NEEDED).flat().some((s) => !scopes.has(s))) {
    say('  To fix a ✗, add those permissions in Graph API Explorer, generate a new token and run this again.');
  }
}

config.meta = { ...config.meta, pageId: page.id, ...(ig ? { igUserId: ig.id } : {}) };
fs.writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
say(`Saved the Page id${ig ? ' and Instagram id' : ''} in ${configFile}.`);

process.stdout.write(JSON.stringify([{
  id: 'mimiMetaPage0001', name: 'Meta Page Token', type: 'httpQueryAuth',
  data: { name: 'access_token', value: page.access_token },
}]));

// Prints the credentials from credentials.template.json that n8n does not have yet.
// The two internal secrets are filled from .env; everything else keeps its PASTE_… placeholder.
import fs from 'node:fs';

const existing = new Set((process.env.EXISTING ?? '').split(/\s+/).filter(Boolean));
const env = Object.fromEntries(
  (fs.existsSync(process.env.MIMI_ENV || '.env') ? fs.readFileSync(process.env.MIMI_ENV || '.env', 'utf8') : '')
    .split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const fromEnv = { mimiGatewayKey01: 'MIMI_GATEWAY_KEY', mimiDmWebhook001: 'N8N_DM_WEBHOOK_SECRET' };

const template = JSON.parse(fs.readFileSync('credentials/credentials.template.json', 'utf8'));
const add = [];
for (const c of template) {
  if (existing.has(c.id)) { console.error(`  already there: ${c.name}`); continue; }
  const slot = structuredClone(c);
  if (fromEnv[c.id] && env[fromEnv[c.id]]) slot.data.value = env[fromEnv[c.id]];
  add.push(slot);
  console.error(`  adding:        ${c.name}`);
}
process.stdout.write(JSON.stringify(add));

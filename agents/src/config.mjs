// Reads agents/.env (if present) and the process environment into one config object.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const AGENTS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function loadEnvFile(file = path.join(AGENTS_DIR, '.env')) {
  // process.loadEnvFile does not override variables that are already set.
  if (fs.existsSync(file)) process.loadEnvFile(file);
}

const list = (v, sep = ',') => String(v ?? '').split(sep).map((s) => s.trim()).filter(Boolean);
const int = (v, d) => (Number.isFinite(Number(v)) && String(v).trim() !== '' ? Math.trunc(Number(v)) : d);

export function readConfig(env = process.env) {
  return {
    supabaseUrl: (env.SUPABASE_URL ?? '').replace(/\/+$/, ''),
    supabaseKey: env.SUPABASE_SECRET_KEY ?? '',
    llm: {
      baseUrl: (env.LLM_BASE_URL || 'http://127.0.0.1:11434/v1').replace(/\/+$/, ''),
      model: env.LLM_MODEL || 'llama3.1:8b',
      apiKey: env.LLM_API_KEY || 'ollama',
      timeoutMs: int(env.LLM_TIMEOUT_MS, 180_000),
    },
    ollamaApiKey: env.OLLAMA_API_KEY ?? '',
    searxngUrl: (env.SEARXNG_URL ?? '').replace(/\/+$/, ''),
    growth: {
      countries: list(env.GROWTH_COUNTRIES || 'United States,United Kingdom'),
      segments: list(env.GROWTH_SEGMENTS || 'dental clinic groups|independent accounting firms', '|'),
      dailyDrafts: Math.min(20, Math.max(0, int(env.GROWTH_DAILY_DRAFTS, 5))),
      searchesPerRun: Math.min(10, Math.max(0, int(env.GROWTH_SEARCHES_PER_RUN, 3))),
    },
    sender: {
      name: env.SENDER_NAME ?? '',
      company: env.SENDER_COMPANY || 'Alphacentauric Studio',
      postalAddress: env.SENDER_POSTAL_ADDRESS ?? '',
      website: env.SENDER_WEBSITE || 'https://alphacentauric.com',
    },
    mimi: {
      baseUrl: (env.MIMI_BASE_URL || 'http://127.0.0.1:8080').replace(/\/+$/, ''),
      key: env.MIMI_GATEWAY_KEY ?? '',
      inboxDir: env.MIMI_INBOX_DIR ?? '',
    },
    tracker: {
      serviceAccountFile: env.FIREBASE_SERVICE_ACCOUNT_FILE ?? '',
      uid: env.TRACKER_UID ?? '',
    },
    report: {
      resendKey: env.RESEND_API_KEY ?? '',
      from: env.REPORT_FROM ?? '',
      to: env.REPORT_TO ?? '',
    },
    hqUrl: env.HQ_URL || 'https://gateway-amber-six.vercel.app',
  };
}

export function problems(cfg) {
  const out = [];
  if (!cfg.supabaseUrl.startsWith('https://')) out.push('SUPABASE_URL is missing or not https.');
  if (!cfg.supabaseKey) out.push('SUPABASE_SECRET_KEY is missing.');
  else if (/^eyJ/.test(cfg.supabaseKey) && !/service_role/.test(Buffer.from(cfg.supabaseKey.split('.')[1] ?? '', 'base64').toString())) {
    out.push('SUPABASE_SECRET_KEY looks like the anon key. Use the secret (sb_secret_...) or service_role key.');
  }
  return out;
}

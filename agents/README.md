# Alphacentauric agent team: Momo, Mimi and Toto

Three agents work as a small management team. **They never send an email to a client or
post anything publicly.** Anything outward-facing becomes a draft in the `approvals` table,
and you approve it in **Agent HQ** inside the Studio workspace app (sidebar → Agent HQ).
Approved emails go out once from your connected Google account through the workspace's Firebase functions.
Who does what, KPIs, permissions and the hand-off protocol: **[TEAM.md](TEAM.md)**.

| Agent | Where it runs | What it does | What it can't do |
|---|---|---|---|
| **Mimi**, CMO (`mimi`) | n8n in `mimi-social/` (unchanged) | Social posts, DM replies (as before) | Publish without your approval in her review page |
| **Momo**, Head of Growth (`growth`) | `agents/` on your Mac | Scores website enquiries; finds prospect companies (self-hosted SearXNG, or Ollama web search), reads their public pages if robots.txt allows, stores the research (`prospects`, `prospect_pages`) and a scored breakdown (`lead_scores`); drafts intro emails (max 5/day) and up to 2 follow-ups; rewrites drafts you send back with a note; hands won clients and hot leads to Toto | Send emails, use LinkedIn/Google Maps/directories, collect personal addresses |
| **Toto**, Head of Operations (`ops`) | `agents/` on your Mac | Daily alerts and daily report, Monday report with KPI scorecard, monthly report; for a won client: checks the workspace for duplicates (read-only), drafts a project plan (phases, tasks, deliverables) and queues the onboarding brief for your approval | Write to the workspace, email clients without your approval |

"Training" = persona prompt + playbook notes (`agent_memory`) + hard rules in code + weekly KPIs. No model
fine-tuning; see TEAM.md for why.

They talk to each other through the `agent_tasks` table (a task queue), log what they do in
`agent_events`, and keep notes in `agent_memory`. All tables are in the Supabase project
`alphacentauric-leads`; the migration is in the Alphacentauric repo:
`supabase/migrations/20261207090000_create_agent_team.sql` and `20261207150000_agent_system_v2.sql`.

**Hand-offs and approvals.** A task in `agent_tasks` is created by one agent (`from_agent`), claimed by
the assigned agent (`to_agent`, row-locked so two can't take it), and ends `done` or `failed` (5 tries
with back-off). If the work needs you, the task waits as `awaiting_approval` linked to the approval, and
closes itself when you decide in HQ (sent = done; rejected = failed). Every step is logged in `agent_events`.

## Schedule (your Mac's time zone, set `TZ` in `.env`)

| When | Job |
|---|---|
| every 2 min | process tasks agents sent each other |
| every 15 min | Momo scores new website enquiries |
| every 30 min | Momo rewrites drafts you sent back with "Request changes" |
| every 30 min | read Mimi: posts waiting for review, failed posts, DMs that need you |
| daily 09:00 | Toto: daily check |
| daily 10:30 | Momo: prospect search (3 searches) |
| daily 11:00 | Momo: drafts intro emails (up to 5) |
| daily 11:30 | Momo: follow-up drafts (day 4 and day 10 after sending, max 2, stops when you mark a reply) |
| daily 18:00 | Toto: daily report |
| daily 08:45 | Toto: monthly report (only on the first run of a new month) |
| Wednesday 10:00 | Momo suggests a post idea to Mimi |
| Monday 08:30 | Toto: weekly report and team scorecard (saved in HQ, optional email to you) |

A Mac that was asleep at the time runs the job when it wakes, the same day.

## The AI model (free)

The agents use any **OpenAI-compatible chat API**. The default is **Ollama** running on your
Mac, which is free and keeps lead and client data on your machine.

1. Install Ollama from https://ollama.com/download and run `ollama pull llama3.1:8b`
   (about 5 GB). `llama3.1:8b` is my starting suggestion, not a tested benchmark: on a
   MacBook Air with 8 GB RAM it may be slow; try `llama3.2:3b` if so, or a bigger model
   if you have 16 GB+. Change `LLM_MODEL` in `.env`.
2. Lead search uses **Ollama's web search API**, which needs a free Ollama account and an API
   key from https://ollama.com/settings/keys (`OLLAMA_API_KEY`). Ollama does not publish its
   free-tier limits; the agent makes about 3 searches and up to ~50 page reads a day.

To switch to a cloud provider later, change `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY`.
Avoid free tiers that train on your data (Gemini's free tier does) for lead and client text.

Honest limits of small local models: they are weaker than Claude/GPT at judgement and
writing. Every reply is checked by code (JSON shape, score ranges, banned phrases, length),
and you approve every email, so a bad draft costs you a click, not a client.

## Set up (about 20 minutes)

1. **Database**: apply the migration above in the Supabase SQL editor (or ask Claude to).
2. `cd agents && cp .env.example .env`, then fill in:
   - `SUPABASE_SECRET_KEY`: Supabase > Project Settings > API keys > secret key. Not the anon key.
   - `OLLAMA_API_KEY`: for lead search.
   - `SENDER_NAME` and `SENDER_POSTAL_ADDRESS`: **required by US law in every commercial
     email**. Until it is set, Momo does not draft outreach. A PO box or registered office is fine.
   - `MIMI_GATEWAY_KEY`: the same value as `MIMI_GATEWAY_KEY` in `mimi-social/.env`.
   - Optional `MIMI_INBOX_DIR`: absolute path of `mimi-social/media/inbox` for weekly post ideas.
   - Optional tracker access, below. Optional weekly email via Resend.
3. `node src/run.mjs check`: tests every connection and changes nothing. `node src/run.mjs team` prints who does what.
4. Try single jobs: `node src/run.mjs once growth.qualify`, `node src/run.mjs once ops.weekly`.
5. Run it all the time with `launchd/com.alphacentauric.agents.plist` (steps inside the file),
   or just `npm start` in a terminal.

### Optional: let Toto (Operations) read the tracker (read-only)

Google Cloud console > project `alphacentauric-tracker-2026` > IAM > Service accounts > create one
with **only** the role *Cloud Datastore Viewer*, create a JSON key, save it outside the repo,
and set `FIREBASE_SERVICE_ACCOUNT_FILE` to its path and `TRACKER_UID` to your Firebase user id
(Firebase console > Authentication > Users). The agent then sees invoices, payments, projects and
how many client-journey emails were sent. It can't change anything with that role.

## Agent HQ in the workspace app (one-time setup)

HQ reads the agent tables through four Firebase callables in `functions/hqServer.cjs`
(`hqSnapshot`, `decideApproval`, `recordApprovalExecution`, `updateProspect`). Only the signed-in owner
can call them, and the Supabase secret key stays in Firebase Secret Manager, never in the browser.

```bash
cd functions
firebase functions:secrets:set HQ_SUPABASE_URL          # https://dofriysxflcujezspnoo.supabase.co
firebase functions:secrets:set HQ_SUPABASE_SECRET_KEY   # the same sb_secret_... key as agents/.env
firebase deploy --only functions
```

Until then, HQ shows a setup note and a "Preview with sample data" button.

What each approval does when you press Approve:

| Kind | Executed by |
|---|---|
| Intro email, follow-up, enquiry reply, client update | `decideApproval` sends it once from your Gmail (suppression list re-checked at send time) |
| Onboarding brief | existing `sendOnboardingBrief` |
| Quotation | existing `sendQuotation` |
| Meeting | existing `bookClientMeeting` |
| Social post | marked approved; Mimi's own review page still publishes |

## Prospect research rules

- Search: self-hosted SearXNG (free). Run `./searxng/setup.sh` on the Mac (Docker, localhost:8888 only),
  then set `SEARXNG_URL=http://127.0.0.1:8888`. When SearXNG is set, the paid Ollama web search is not called.
  Ollama web search (`OLLAMA_API_KEY`) still works as a fallback if you buy credits.
  No scraping of Google, Google Maps, Yelp, LinkedIn or directories.
- Pages are read with a plain HTTPS request (`pageReader` in `src/research.mjs`: HTML only, 2 MB cap, 20 s timeout);
  Ollama web fetch is only a fallback when a key is set.
- Every page fetch is checked against the site's `robots.txt` first (user agent `AlphacentauricResearchBot`);
  blocked sites are skipped and counted.
- One prospect per domain (unique index); the domain is checked before any page is read.
- Stored per prospect: category, city/region/country, shared inbox, phone, social links, problems seen
  on the site, services we could offer, a summary, and the pages read (`prospect_pages`, text excerpt ≤ 8 KB).
- The AI's answer must pass a schema check (`validateResearch` in `src/research.mjs`) or it is retried.

## Lawful outreach (please read; not legal advice)

- Only company websites found through web search are used. LinkedIn, social networks,
  directories and data brokers are blocked in `src/compliance.mjs`.
- Only shared company inboxes published on the company's own site (`info@`, `hello@`, `sales@`...)
  are kept. Named people's addresses are ignored.
- One-person businesses are skipped (UK PECR treats sole traders like consumers: no cold email).
- Default countries are the **US and UK**. Germany and several other EU countries require prior
  consent for marketing email even to businesses, and Canada (CASL) has strict consent rules too.
  Don't add them without advice.
- Every draft ends with your name, company, postal address and a clear opt-out (CAN-SPAM).
- Opt-outs: in HQ, "Reject + opt out" or the prospect stage "opted-out" adds the address to `suppression_list`; the agents check it
  before every draft. Honour opt-outs within 10 business days (CAN-SPAM).
- Send from your normal mailbox, a handful a day. Bulk sending from Gmail risks your account.

## Files

```
src/run.mjs         entry point and scheduler loop        src/schedule.mjs  job times
src/growth.mjs      Growth agent                          src/ops.mjs       Operations agent
src/mimi.mjs        bridge to Mimi's gateway API          src/tracker.mjs   read-only tracker access
src/team.mjs        personas, KPIs, hand-offs, persona prompt   src/core.mjs  events, runs, approvals, memory, task queue
src/compliance.mjs  outreach rules                        src/clients.mjs   HTTP clients
src/research.mjs    robots.txt, contacts, SearXNG, research schema
test/               `npm test` (no network needed)
```

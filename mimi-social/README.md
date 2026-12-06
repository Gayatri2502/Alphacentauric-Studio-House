# Mimi · Alphacentauric Social Media Desk

Mimi is Alphacentauric's AI CMO (Chief Marketing Officer). This folder is her **social media department**: a locally runnable [n8n](https://n8n.io) project (n8n = a visual workflow automation tool) that turns a folder of photos, videos and notes into platform-specific posts, and answers Instagram and Facebook DMs.

Everything runs on your computer with Docker. Nothing is published until you connect your accounts, and by default **nothing is published without your approval**.

## How it works

**Walkthrough of every workflow, node by node, with n8n screenshots: [docs/workflows](docs/workflows/README.md).**

```
 media/inbox/<post-name>/            you drop files here
   brief.md  (what the post is about)
   photo.jpg, clip.mp4 ...
        │
        ▼  every 10 min
 ┌───────────────────────────────────────────────────────────────┐
 │ n8n                                                           │
 │  1 Trend Radar   daily: Claude searches the web for trends    │
 │  2 Draft Writer  looks at your photos + trend brief, writes   │
 │                  captions / hashtags / keywords per platform  │
 │  3 Publisher     posts APPROVED drafts to each platform       │
 │  4 DM Auto-Reply Instagram + Facebook DMs                     │
 └──────────────▲──────────────────────────────┬─────────────────┘
                │                              │
 ┌──────────────┴──────────────────────────────▼─────────────────┐
 │ Mimi Gateway (small Node service, no dependencies)            │
 │  :8080 private  review page + API for n8n     (never expose)  │
 │  :8081 public   approved media + Meta webhook (tunnel here)   │
 └───────────────────────────────────────────────────────────────┘
```

**Why a gateway?** n8n 2.0 and later switched off its "watch a folder" node by default for security, and Meta must download your media from a public web address while your computer is private. The gateway solves both: it reads the folder, keeps track of each post's status, checks that incoming DMs really come from Meta (signature check), and exposes **only approved media** under unguessable links.

| Platform | What Mimi does | Status |
|---|---|---|
| Instagram | post, carousel, reel, story | built, tested against mocks only |
| Facebook Page | text, photo, video | built, tested against mocks only |
| Threads | text, image, video | built, tested against mocks only |
| LinkedIn | text + image post (personal or company) | built, tested against mocks only |
| YouTube + Shorts | upload with title/description/tags | built, tested against mocks only |
| X | text post (no links by default, see costs) | built, tested against mocks only |
| Instagram + Facebook DMs | auto-reply, one follow invitation, human handoff | built, tested against mocks only |
| LinkedIn DMs | **not possible** (see [docs/LIMITS.md](docs/LIMITS.md)) | not built |

"Tested against mocks" means: the real n8n 3.4.4 and the real gateway ran all four workflows against fake platform servers (`test/e2e/run-e2e.sh`). It proves the workflow logic, payload shapes and failure handling. It does **not** prove that Meta, LinkedIn, X or Google accept the requests. Your first real post per platform is the real test. Read the "unverified" list in [docs/LIMITS.md](docs/LIMITS.md).

## Quick start

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. `cp .env.example .env` and fill it in (see [docs/SETUP.md](docs/SETUP.md) step 2).
3. `cp config/mimi.config.example.json config/mimi.config.json` and edit your brand text.
4. `./scripts/import.sh`
5. Open **http://localhost:5678** (n8n, or the `N8N_HOST_PORT` you set) and **http://localhost:8080** (review page).
6. Connect platforms one at a time: [docs/SETUP.md](docs/SETUP.md). **Start with Facebook + Instagram + LinkedIn.**
   Facebook and Instagram connect with `./scripts/connect-meta.sh`; LinkedIn and YouTube with **Connect my account** in n8n.
7. `./scripts/check-connections.sh` shows which accounts work (it only reads, never posts).

## Daily use

1. Make a folder in `media/inbox/`, e.g. `2026-12-10-crm-kit/`.
2. Put your photos/videos in it and write `brief.md` (copy `media/inbox/_example-post/brief.md`).
3. Within ~10 minutes Mimi writes drafts. Open **http://localhost:8080**, edit anything, click **Approve & publish**.
4. Within ~5 minutes the Publisher posts it. The review page shows the result or the exact error for each platform.

Folders starting with `_` or `.` are ignored. Want fully automatic? Add `publish: auto` to a brief. I recommend `review` until you trust the output: an AI that posts under your brand name without a human check is a reputation risk.

## What it costs (estimates, verify before relying on them)

| Item | Estimate | Basis |
|---|---|---|
| Claude, per post (drafts for 6 platforms) | roughly $0.05 to $0.20 | `claude-opus-5-5` at $4 / $20 per million input / output tokens (from the Claude API skill's price table); about 5-10K input tokens and 2-3K output tokens per post. My estimate, not measured. |
| Claude, daily trend research | web search adds a per-search fee that I could not verify | check the Anthropic pricing page |
| X API | $0.015 per post, **$0.20 per post that contains a link** | docs.x.com pricing page; you must buy credits first |
| Meta, LinkedIn, Threads, YouTube APIs | $0 | but need app setup and review, see limits |
| Cloudflare Tunnel | $0, but you need a domain (~$10/year) | |

To cut cost: set `llm.model` to `claude-sonnet-5-5` in the config (about half the price) and `draftEffort` to `low`.

## Project layout

```
docker-compose.yml        n8n + gateway (+ optional Cloudflare tunnel)
workflows/                the importable n8n workflows (JSON): 4 automations + a read-only connection check
scripts/build-workflows.mjs   generates the JSON; edit here, then re-run
scripts/build-workflow-docs.mjs  regenerates the diagrams + node tables in docs/workflows
scripts/import.sh         one-command start + import (also adds empty credential slots)
scripts/connect-meta.sh   connects your Facebook Page + Instagram (token exchange, ids into config)
scripts/check-connections.sh  read-only test of every connected account
gateway/                  media inbox, review UI, webhook (Node, tests included)
config/                   brand voice, IDs, endpoints (no secrets)
credentials/              credential template for n8n (real file is git-ignored)
test/e2e/                 end-to-end test with fake platform APIs
docs/SETUP.md             step-by-step account and token setup
docs/LIMITS.md            what the platforms really allow, and what is unverified
docs/workflows/           how each workflow works, with diagrams and screenshots
```

## Tests

```
cd gateway && npm test            # 7 unit/integration tests, no Docker needed
./test/e2e/run-e2e.sh             # full n8n run against fake APIs (needs Docker, ~3 min)
```

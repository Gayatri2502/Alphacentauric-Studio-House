# How Mimi's n8n workflows work

Mimi is Alphacentauric's AI marketing agent. It runs as **4 n8n workflows** plus a small helper service, the **Mimi Gateway**. This folder shows how each workflow is built, node by node, with screenshots from a real n8n 3.4.4 and a test run.

| # | Workflow | Starts when | Nodes | What it does |
|---|---|---|---|---|
| 1 | [Trend Radar](01-trend-radar.md) | Every day at 07:00 | 8 | Claude searches the web for trends in your niches and saves a short brief. |
| 2 | [Draft Writer](02-draft-writer.md) | Every 10 minutes | 14 | Reads new post folders (photos + `brief.md`) and writes a caption for each platform. |
| 3 | [Publisher](03-publisher.md) | Every 5 minutes | 47 | Posts what you approved to Instagram, Facebook, Threads, LinkedIn, YouTube and X. |
| 4 | [DM Auto-Reply](04-dm-auto-reply.md) | A message arrives | 12 | Replies to Instagram and Facebook DMs and invites people to follow. |

![The Publisher workflow after a successful test run](images/03-publisher-run.png)

*The Publisher after a test run. Green nodes and lines ran successfully. The run used fake platform APIs, so nothing was posted.*

## The whole system on one page

```mermaid
flowchart LR
  inbox(["You: photos + brief.md<br/>in media/inbox"])
  review(["You: approve posts<br/>on the review page"])
  meta(["Meta: someone<br/>sends a DM"])
  subgraph docker["Your computer · Docker"]
    gw["Mimi Gateway<br/>folders · post status · review page"]
    w1["1 Trend Radar"]
    w2["2 Draft Writer"]
    w3["3 Publisher"]
    w4["4 DM Auto-Reply"]
  end
  claude["Claude API"]
  platforms["Instagram · Facebook · Threads<br/>LinkedIn · YouTube · X"]
  inbox --> gw
  review --> gw
  meta -->|signed webhook| gw
  gw <--> w1 & w2 & w3 & w4
  w1 & w2 & w4 --> claude
  w3 & w4 --> platforms
```

The workflows never read folders or store anything themselves. They ask the gateway for work (new posts, approved posts, the trend brief, whether a DM may be answered) and send results back to it.

### The life of one post

Each post folder has a status. The gateway changes it, and each workflow only picks up posts in the status it handles.

```mermaid
stateDiagram-v2
  [*] --> new: you add a folder
  new --> drafting: Draft Writer claims it
  drafting --> drafted: drafts saved
  drafting --> approved: drafts saved and brief says publish auto
  drafted --> approved: you click Approve
  drafted --> rejected: you click Reject
  drafted --> new: you click Regenerate
  approved --> publishing: Publisher claims it
  publishing --> published: every platform worked
  publishing --> partial: some platforms failed
  publishing --> failed: all platforms failed
  drafting --> failed: Claude error
```

## How the screenshots were made

The screenshots come from n8n 3.4.4 in Docker, running the exact JSON files in [`../../workflows`](../../workflows). The "run" screenshots come from the end-to-end test (`test/e2e/run-e2e.sh`). It replaces Claude, Meta, LinkedIn, YouTube and X with a fake server (`test/e2e/mock-apis.mjs`), so the workflows run for real but nothing is posted. Any captions or replies in the screenshots are canned test text from that fake server, not Claude's writing.

## Open the workflows in your own n8n

1. Start Mimi with `./scripts/import.sh` (see [SETUP.md](../SETUP.md)). It imports all 4 workflows.
2. Open n8n. It is on `http://localhost:5678` by default, or `http://localhost:5679` if you set `N8N_HOST_PORT=5679` in `.env`.
3. Open **Overview** and click a workflow named `Mimi · …`. Double-click any node to see its settings. After a run, open the **Executions** tab to see the data that went through each node.

## Design decisions, and why

| Decision | Why |
|---|---|
| **A gateway service next to n8n** | n8n's local file trigger is disabled in recent versions, and Instagram, Facebook and Threads download media from a public URL. The gateway reads the folders, serves only approved media publicly, checks Meta's webhook signature, and stores post status in plain JSON files. n8n itself is never exposed to the internet. |
| **Atomic "claim" before working on a post** | Schedules can overlap (a slow run is still going when the next one starts). The claim moves `new → drafting` or `approved → publishing` in one locked step, so a post is never drafted or published twice. |
| **Error outputs on every API call** | A failing platform should not stop the others. Every HTTP node has a second, "error" output that leads to **Format failure → Report result**. The post ends as `partial` and the review page shows which platform failed and why. |
| **Claude structured outputs** | The Draft Writer and DM Auto-Reply ask Claude for JSON that matches a schema (`output_config.format`). The next node can parse the answer without guessing. |
| **Human approval by default** | Posts wait on the review page unless the brief says `publish: auto`. AI-written posts in your brand's name should be checked by a person. |
| **Workflows generated from code** | [`scripts/build-workflows.mjs`](../../scripts/build-workflows.mjs) writes the JSON files. Code can be reviewed, diffed and tested. You can still edit in the n8n editor and export. |
| **Credentials referenced by fixed IDs** | Importing wires every node to the right credential, without clicking through 40+ nodes. |

## How to change a workflow

1. Edit [`scripts/build-workflows.mjs`](../../scripts/build-workflows.mjs).
2. Run `node scripts/build-workflows.mjs` to rewrite `workflows/*.json`.
3. Run `node scripts/build-workflow-docs.mjs` to update the diagrams and node tables on these pages.
4. Run `./test/e2e/run-e2e.sh` to check everything still works against the fake APIs.
5. Run `./scripts/import.sh` to load the new version into your n8n.

## n8n words used on these pages

| Word | Meaning |
|---|---|
| **Node** | One step in a workflow: an API call, some JavaScript, a decision, a wait. |
| **Item** | One piece of data moving between nodes. One post, or one platform job, is one item. |
| **Trigger** | The node that starts a workflow: a schedule, a manual click, or a webhook. |
| **Execution** | One run of a workflow. n8n keeps each run, so you can open it and see every node's input and output. |
| **Credential** | A saved API key or login, stored encrypted by n8n and used by nodes. |
| **Expression** | `{{ … }}` inside a field. It reads data from earlier nodes, such as `{{ $json.id }}`. |
| **Webhook** | A URL that starts a workflow when another service sends it data. |

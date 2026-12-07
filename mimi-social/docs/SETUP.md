# Setup guide

Work through the steps in order. Every platform is optional: a platform without credentials simply fails with a clear error on the review page while the others keep working. Remove platforms you have not set up from `defaults.platforms` in `config/mimi.config.json`.

Menu names on developer portals change often. If a label below does not match, search the portal for the permission name (those are stable).

## 1. Prerequisites

- Docker Desktop running.
- Ollama installed and running on the Mac (https://ollama.com/download), with the model pulled: `ollama pull qwen2.5:14b` (or `llama3.1:8b` on 8 GB RAM). Free, runs locally.
- A free ollama.com account and API key for web search (Settings → Keys). Only the trend radar uses it.
- For Meta: a **Facebook Page**, and an **Instagram Business or Creator account linked to that Page**.

## 2. Fill in `.env`

```
cp .env.example .env
openssl rand -hex 32    # -> N8N_ENCRYPTION_KEY
openssl rand -hex 24    # -> MIMI_GATEWAY_KEY
openssl rand -hex 16    # -> META_VERIFY_TOKEN
openssl rand -hex 16    # -> N8N_DM_WEBHOOK_SECRET
```

Keep `.env` private. Losing `N8N_ENCRYPTION_KEY` means losing every credential saved in n8n.

`MIMI_MEDIA_DIR` can point anywhere on your Mac, for example `/Users/you/Alphacentauric/Social` (keep the `inbox` folder inside it).

## 3. Public address (needed for Instagram, Facebook, Threads and DMs)

Meta downloads your media from a public HTTPS address, and sends DMs to one. Recommended: **Cloudflare Tunnel** (free, stable address, no open ports).

1. Put a domain on Cloudflare (for example `alphacentauric.com`).
2. Cloudflare dashboard → Zero Trust → Networks → Tunnels → Create tunnel (type *cloudflared*). Copy the **token** into `CLOUDFLARE_TUNNEL_TOKEN`.
3. In the tunnel, add a **public hostname**: `mimi.alphacentauric.com` → service `http://gateway:8081`.
   Point it at **8081 only**. Never publish 8080 (review page) or 5678 (n8n).
4. Set `PUBLIC_BASE_URL=https://mimi.alphacentauric.com` in `.env`.
5. Start with the tunnel: `docker compose --profile tunnel up -d`.
6. Check: `https://mimi.alphacentauric.com/health` should show `{"ok":true}`.

Quick test alternative: `ngrok http 8081`. Free ngrok addresses can change, which breaks the Meta webhook each time, so use it only to try things.

## 4. Configure Mimi

```
cp config/mimi.config.example.json config/mimi.config.json
```

Edit `brand` (who you are, audience, voice, niches), `dm.knowledge` (facts Mimi may tell people in DMs, nothing else), and the IDs you collect in the steps below. Then start everything and import the workflows:

```
./scripts/import.sh
```

## 5. Credentials in n8n

Two ways, pick one:

- **File (fastest):** `cp credentials/credentials.template.json credentials/credentials.json`, paste your secrets, run `./scripts/import.sh` again, then **delete `credentials/credentials.json`** (n8n now stores them encrypted).
- **n8n UI:** open http://localhost:5678 → Credentials → create each one with the exact name below, then open each workflow and pick it in the red-marked nodes.

| n8n credential name | Type | What goes in |
|---|---|---|
| Mimi Gateway Key | Header Auth | name `x-mimi-key`, value = `MIMI_GATEWAY_KEY` |
| Mimi DM Webhook Secret | Header Auth | name `x-mimi-webhook-secret`, value = `N8N_DM_WEBHOOK_SECRET` |
| Ollama Web Search Key | Header Auth | name `Authorization`, value = `Bearer ` + your ollama.com key |
| Meta Page Token | Query Auth | name `access_token`, value = Page token (step 6) |
| Threads Token | Query Auth | name `access_token`, value = Threads token (step 7) |
| LinkedIn account | LinkedIn OAuth2 API | client id/secret (step 8), then click **Connect** |
| YouTube account | YouTube OAuth2 API | Google client id/secret (step 9), then **Connect** |
| X account | X OAuth2 API | client id/secret (step 10), then **Connect** |

For the OAuth ones (LinkedIn, YouTube, X), n8n shows an **OAuth Redirect URL** in the credential screen (`http://localhost:5678/rest/oauth2-credential/callback`). Paste it into the platform's app settings before clicking Connect.

Now test the AI part with no social accounts: put a photo and a `brief.md` in `media/inbox/test-1/`, open the **Mimi · 2 Draft Writer** workflow, click **Execute workflow**, and look at http://localhost:8080.

## 6. Facebook Page + Instagram (one Meta app, one token)

1. https://developers.facebook.com → My Apps → Create app → use case for managing a business / Pages and Instagram. Business type.
2. Add the products **Instagram** (Instagram API with Facebook Login) and **Messenger** (for DMs), and **Webhooks**.
3. Permissions Mimi uses: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `pages_manage_metadata`, `pages_messaging`, `instagram_basic`, `instagram_content_publish`, `instagram_manage_messages`, `business_management`. Video posts on the Page may also need `publish_video`.
4. Graph API Explorer → select your app → select those permissions → **Generate Access Token** (user token) → then exchange it for a **long-lived** user token (Access Token Debugger → Extend) → call `GET /me/accounts` to get the **Page access token** and **Page ID**.
5. Instagram account ID: `GET /<PAGE_ID>?fields=instagram_business_account`.
6. Put Page token in the n8n credential **Meta Page Token**; put `pageId` and `igUserId` in `config/mimi.config.json`.
7. Check the token in the Access Token Debugger: it should say "Expires: Never" for a Page token made from a long-lived user token. If not, repeat step 4.

**DM webhooks (after step 3 is done):**

1. App → Webhooks → Page object: callback URL `https://mimi.alphacentauric.com/meta/webhook`, verify token = `META_VERIFY_TOKEN`. Subscribe to `messages`.
2. Same for the **Instagram** object, field `messages`.
3. App settings → Basic → copy **App secret** into `META_APP_SECRET`, then `docker compose up -d` again.
4. Subscribe your Page to the app (Messenger settings → Webhooks → add subscriptions for your Page).
5. Activate the workflow **Mimi · 4 DM Auto-Reply** in n8n (toggle/publish).
6. Send a DM to your Page from another account. You should get Mimi's reply within seconds.

While the app is in Development mode, only people with a role on the app (you, testers) get replies. Live mode requires Meta app review for the messaging permissions.

## 7. Threads

1. In the same or a new Meta app, add the **Threads API** use case. Permissions: `threads_basic`, `threads_content_publish`.
2. Add your Threads account as a **Threads Tester** in the app roles, and accept the invite in the Threads app settings.
3. Generate a token in the app dashboard (Threads use case → Settings / User Token Generator) and exchange it for a long-lived one.
4. Get your user id: `GET https://graph.threads.net/v1.0/me?fields=id,username&access_token=...` → `threads.userId` in the config.
5. Put the token in **Threads Token**. Set a reminder to renew it about every 50 days.

## 8. LinkedIn

1. https://www.linkedin.com/developers/apps → Create app (it must be linked to a LinkedIn Company Page; you can use Alphacentauric's page).
2. Products: add **Share on LinkedIn** (gives `w_member_social`) and **Sign In with LinkedIn using OpenID Connect** (gives your member id).
   To post **as the company page** you need the **Community Management API** product (`w_organization_social`), which LinkedIn reviews separately.
3. Auth tab: add the n8n OAuth redirect URL. Copy client id and secret into the **LinkedIn account** credential and click Connect.
4. Your author URN: `urn:li:person:<id>` where `<id>` is the `sub` value from `GET https://api.linkedin.com/v2/userinfo`. For a page: `urn:li:organization:<page id>`. Put it in `linkedin.authorUrn`.
5. `linkedin.version` is a `YYYYMM` version. LinkedIn retires old versions after about a year; update it when posts start failing with a version error.

## 9. YouTube

1. https://console.cloud.google.com → new project → enable **YouTube Data API v3**.
2. OAuth consent screen: External, add yourself as a test user. Scope: `https://www.googleapis.com/auth/youtube.upload` (n8n's YouTube credential requests YouTube scopes for you).
3. Credentials → OAuth client ID → Web application → add the n8n redirect URL. Copy id/secret into **YouTube account** and Connect.
4. Upload one test video. Expect it to be **private**: unverified projects are reportedly locked to private until you pass YouTube's API audit (see LIMITS.md). Keep `youtube.privacyStatus` as `private` and publish manually in YouTube Studio until then.

## 10. X (optional, paid)

1. https://developer.x.com → create a project and app → User authentication settings: OAuth 2.0, type "Web App", permissions **Read and write**, callback = n8n redirect URL.
2. Buy API credits and set a **spending limit** in the Developer Console.
3. Copy client id/secret into **X account** and Connect.
4. Each post costs about $0.015, or $0.20 if it contains a link. Mimi strips links unless `x.allowLinks` is `true`.

## 11. Go live

1. In n8n, activate (publish) the four workflows.
2. Drop a real post folder in the inbox, approve it on the review page, and watch the Publisher execution in n8n.
3. Check each platform. If one failed, the review page shows the platform's error. Fix, then click **Regenerate drafts** or approve again.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Review page asks for a key | Enter `MIMI_GATEWAY_KEY`. |
| Draft Writer does nothing | No folder with status `new`, or `brief.md` missing. Folder names must start with a letter or digit. |
| Instagram error "media URL not reachable" / 9004 | Tunnel down or `PUBLIC_BASE_URL` wrong. Open `PUBLIC_BASE_URL/health`. |
| `(#200)` or `(#10)` permission errors | Token lacks a permission from step 6.3, or you are not an admin of the Page. |
| DMs not answered | Workflow 4 not active; webhook not verified; `META_APP_SECRET` wrong (gateway logs show `Bad signature`); or the person messaged more than 24 h ago. |
| LinkedIn 403 | Missing `w_member_social`, or posting as a page without `w_organization_social`. |
| YouTube video private | Expected until your project passes the audit. |
| Post stuck in `publishing` | n8n stopped mid-run. Check the execution, then set status by hand: `curl -X POST -H "x-mimi-key: $KEY" -H 'content-type: application/json' -d '{"to":"failed"}' localhost:8080/api/posts/<id>/status` |

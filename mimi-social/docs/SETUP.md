# Setup guide

Work through the steps in order. Every platform is optional: a platform without credentials simply fails with a clear error on the review page while the others keep working. Remove platforms you have not set up from `defaults.platforms` in `config/mimi.config.json`.

Menu names on developer portals change often. If a label below does not match, search the portal for the permission name (those are stable).

## 1. Prerequisites

- Docker Desktop running.
- An Anthropic API account: sign in at https://console.anthropic.com, create an API key, add a small credit balance and a monthly spend limit.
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
   Point it at **8081 only**. Never publish 8080 (review page) or n8n's port.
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

`./scripts/import.sh` already created every credential Mimi uses, with the exact name, id and settings the workflows expect (it runs `./scripts/add-credential-slots.sh`, which never overwrites a credential you already filled in). So you do **not** create credentials or re-pick them in nodes. You only open each one in n8n (**Overview → Credentials**) and replace the `PASTE_…` values:

| n8n credential | How to fill it |
|---|---|
| Mimi Gateway Key, Mimi DM Webhook Secret | Already filled from `.env`. Nothing to do. |
| Anthropic API Key | Paste your Anthropic key into **Value**. |
| Meta Page Token | Don't edit by hand: `./scripts/connect-meta.sh` fills it (step 6). |
| Threads Token | Paste the Threads token (step 7). |
| LinkedIn account | Paste client id and secret (step 8), then **Connect my account**. |
| YouTube account | Paste Google client id and secret (step 9), then **Connect my account**. |
| X account | Paste client id and secret (step 10), then **Connect my account**. |

**OAuth Redirect URL** (LinkedIn, YouTube, X): n8n shows it at the top of the credential screen. It is `http://localhost:<N8N_HOST_PORT>/rest/oauth2-credential/callback`, so `http://localhost:5679/rest/oauth2-credential/callback` if you run Mimi's n8n on 5679. Paste exactly that into the platform's app settings before clicking Connect.

Prefer a file? `cp credentials/credentials.template.json credentials/credentials.json`, paste your secrets, run `./scripts/import.sh`, then **delete `credentials/credentials.json`** (n8n stores them encrypted; git ignores the file).

Now test the AI part with no social accounts: put a photo and a `brief.md` in `media/inbox/test-1/`, open the **Mimi · 2 Draft Writer** workflow, click **Execute workflow**, and look at http://localhost:8080.

## 6. Facebook Page + Instagram (one Meta app, one script)

You need: a **Facebook Page** you are an admin of, and an **Instagram professional account (Business or Creator) linked to that Page** (Instagram app → Settings → Business tools / Account type → connect a Facebook Page).

1. https://developers.facebook.com → My Apps → **Create app**. Pick the use cases for managing a Page and Instagram content/messaging (business type).
2. App → **App settings → Basic**: note the **App ID** and click Show on **App secret**.
3. Open **Graph API Explorer** (Tools menu). Top right: choose your app, then **User token**. Add these permissions:
   `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish` (posting), plus `pages_messaging`, `pages_manage_metadata`, `instagram_manage_messages` (DM replies). If your Page belongs to a Meta business portfolio, also add `business_management`.
4. Click **Generate Access Token**, tick your Page and Instagram account in the Meta pop-up, and copy the token.
5. Within an hour, in the `mimi-social` folder run:

   ```
   ./scripts/connect-meta.sh
   ```

   It asks for the App ID, App secret and token (secret input is hidden), then:
   - swaps the token for a long-lived one and creates a **Page token that does not expire**,
   - lets you pick the Page if you manage several,
   - saves the Page token in the n8n credential **Meta Page Token**,
   - writes `meta.pageId` and `meta.igUserId` into `config/mimi.config.json`,
   - lists any missing permission (✗) so you can fix it before posting,
   - puts the App secret into `META_APP_SECRET` in `.env` if it was empty (the gateway needs it to verify DM webhooks).
6. Run `./scripts/check-connections.sh` (step 11). Facebook Page and Instagram should show ✓.

Posting to Instagram and Facebook also needs the public address from step 3, because Meta downloads your photos and videos from it. If your Page role comes through a business portfolio, Meta may also ask for `ads_management` or `ads_read` when publishing to Instagram.

**DM webhooks (after the permissions above work):**

1. App → Webhooks → Page object: callback URL `https://mimi.alphacentauric.com/meta/webhook`, verify token = `META_VERIFY_TOKEN`. Subscribe to `messages`.
2. Same for the **Instagram** object, field `messages`.
3. Subscribe your Page to the app (Messenger settings → Webhooks → add subscriptions for your Page).
4. Activate the workflow **Mimi · 4 DM Auto-Reply** in n8n (toggle/publish).
5. Send a DM to your Page from another account. You should get Mimi's reply within seconds.

While the app is in Development mode, only people with a role on the app (you, testers) get replies. Live mode requires Meta app review for the messaging permissions.

## 7. Threads

1. In the same or a new Meta app, add the **Threads API** use case. Permissions: `threads_basic`, `threads_content_publish`.
2. Add your Threads account as a **Threads Tester** in the app roles, and accept the invite in the Threads app settings.
3. Generate a token in the app dashboard (Threads use case → Settings / User Token Generator) and exchange it for a long-lived one.
4. Get your user id: `GET https://graph.threads.net/v1.0/me?fields=id,username&access_token=...` → `threads.userId` in the config.
5. Put the token in **Threads Token**. Set a reminder to renew it about every 50 days.

## 8. LinkedIn

1. https://www.linkedin.com/developers/apps → **Create app**. LinkedIn requires a Company Page for the app; Alphacentauric's page works.
2. **Products** tab: request **Share on LinkedIn** (gives `w_member_social`) and **Sign In with LinkedIn using OpenID Connect** (gives your member id). Both are self-serve and usually approved at once.
3. **Auth** tab: under *Authorized redirect URLs* add the n8n redirect URL from step 5. Copy **Client ID** and **Primary Client Secret**.
4. In n8n open the **LinkedIn account** credential, paste both, leave **Organization Support** and **Legacy** switched **off** (the slot already has them off), and click **Connect my account**.
   With either switch on, n8n asks LinkedIn for permissions a standard app doesn't have, and the sign-in fails.
5. Run `./scripts/check-connections.sh`. It reads your member id and fills `linkedin.authorUrn` (`urn:li:person:<id>`) for you. Posts go to your **personal profile**.
6. Posting **as the company page** (`urn:li:organization:<page id>`) needs the **Community Management API** product (`w_organization_social`), which LinkedIn reviews separately. After approval, switch Organization Support on and set `linkedin.authorUrn` to the organization URN.
7. LinkedIn tokens for standard apps last **60 days** with no automatic refresh. When LinkedIn posts start failing with 401, open the credential and click **Connect my account** again.
8. `linkedin.version` is a `YYYYMM` version. LinkedIn retires old versions after about a year; update it when posts start failing with a version error.

## 9. YouTube

1. https://console.cloud.google.com → create a project → **APIs & Services → Library** → enable **YouTube Data API v3**.
2. **OAuth consent screen** (Google Auth Platform): External. Add yourself under **Test users** (the Google account that owns the YouTube channel).
3. **Clients → Create client → Web application**. Under *Authorized redirect URIs* add the n8n redirect URL from step 5. Copy the client ID and secret.
4. In n8n open the **YouTube account** credential, paste both, and click **Connect my account**. Pick the channel's Google account and allow access.
   The slot asks only for `youtube.upload` (to post) and `youtube.readonly` (to check the channel), not full control of the channel.
5. Run `./scripts/check-connections.sh`. YouTube should show your channel name.
6. While the consent screen is in **Testing**, Google lets the sign-in expire after **7 days**; reconnect when YouTube posts fail with 401. Setting the app to **In production** removes that limit, but Google then shows an "unverified app" warning until it reviews the app.
7. Expect uploads to be **private**: unverified projects are locked to private until you pass YouTube's API audit (see LIMITS.md). Keep `youtube.privacyStatus` as `private` and publish from YouTube Studio until then.

## 10. X (optional, paid)

1. https://developer.x.com → create a project and app → User authentication settings: OAuth 2.0, type "Web App", permissions **Read and write**, callback = n8n redirect URL.
2. Buy API credits and set a **spending limit** in the Developer Console.
3. Copy client id/secret into **X account** and Connect.
4. Each post costs about $0.015, or $0.20 if it contains a link. Mimi strips links unless `x.allowLinks` is `true`.

## 11. Check every connection

```
./scripts/check-connections.sh
```

It runs the workflow **Mimi · 0 Connection check**, which only **reads** from each account (Page name, Instagram username, LinkedIn member id, YouTube channel, Claude model list) and never posts. Example:

```
✓ Claude (Anthropic)  key works
✓ Facebook Page       Alphacentauric (1234567890)
✓ Instagram           @alphacentauric (17841400000000000)
✓ LinkedIn            Your Name (urn:li:person:AbC123)
✗ YouTube             401 - Request had invalid authentication credentials ...
```

A ✗ tells you which credential to fix. Run it again after every change, and whenever a platform starts failing (tokens expire: LinkedIn after 60 days, YouTube after 7 days in Testing). You can also run the workflow from the n8n editor.

## 12. Go live

1. In n8n, activate (publish) workflows 1 to 4.
2. Drop a real post folder in the inbox, approve it on the review page, and watch the Publisher execution in n8n.
3. Check each platform. If one failed, the review page shows the platform's error. Fix, then click **Regenerate drafts** or approve again.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Review page asks for a key | Enter `MIMI_GATEWAY_KEY`. |
| Draft Writer does nothing | No folder with status `new`, or `brief.md` missing. Folder names must start with a letter or digit. |
| Instagram error "media URL not reachable" / 9004 | Tunnel down or `PUBLIC_BASE_URL` wrong. Open `PUBLIC_BASE_URL/health`. |
| `(#200)` or `(#10)` permission errors | Token lacks a permission from step 6.3, or you are not an admin of the Page. Add it, generate a new token, run `./scripts/connect-meta.sh` again. |
| `connect-meta.sh` sees no Page | Tick the Page in the Meta pop-up when generating the token; add `business_management` if the Page is in a business portfolio. |
| LinkedIn sign-in says the scope is not authorized | Organization Support or Legacy is on in the LinkedIn credential, or a product from step 8.2 is missing. |
| Google "redirect_uri_mismatch" | The redirect URI in Google Cloud doesn't exactly match the one n8n shows (port included). |
| LinkedIn or YouTube 401 after weeks of working | The sign-in expired (step 8.7, 9.6). Open the credential and click Connect my account. |
| DMs not answered | Workflow 4 not active; webhook not verified; `META_APP_SECRET` wrong (gateway logs show `Bad signature`); or the person messaged more than 24 h ago. |
| LinkedIn 403 | Missing `w_member_social`, or posting as a page without `w_organization_social`. |
| YouTube video private | Expected until your project passes the audit. |
| Post stuck in `publishing` | n8n stopped mid-run. Check the execution, then set status by hand: `curl -X POST -H "x-mimi-key: $KEY" -H 'content-type: application/json' -d '{"to":"failed"}' localhost:8080/api/posts/<id>/status` |

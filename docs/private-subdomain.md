# Private subdomain for the Studio app

The Studio app runs on its own private subdomain of alphacentauric.com, in its own
Vercel project. It shares nothing with the public website, so a problem on the
public site cannot reach the Studio login.

The subdomain name is only stored in Vercel and DNS, never in this public repo.
Pick something hard to guess (not "admin", "hq", "studio").

## Layers of protection (strongest first)
1. **Studio sign-in + Firestore rules** – the real lock. Turn on MFA where you can.
2. **Password prompt** (`STUDIO_GATE_USER` / `STUDIO_GATE_PASSWORD`) – strangers and bots can't load the app code.
3. **One entry point** (`STUDIO_HOST`) – in production, the `*.vercel.app` address answers 404.
4. **noindex + strict CSP + no framing** – set in `vercel.json` and `index.html`.

## Setup
1. **Vercel → project "gateway" → Settings → Domains**: add `<your-name>.alphacentauric.com`.
2. **DNS** (wherever alphacentauric.com's DNS is managed): add the CNAME record Vercel shows (usually `cname.vercel-dns.com`).
   If the domain already uses Vercel's nameservers, Vercel adds it for you.
3. **Vercel → Settings → Environment Variables (Production)**:
   - `STUDIO_HOST` = `<your-name>.alphacentauric.com`
   - `STUDIO_GATE_USER` / `STUDIO_GATE_PASSWORD` = a username and a long password (optional but recommended)
   Then redeploy.
4. **Firebase console → Authentication → Settings → Authorized domains**: add `<your-name>.alphacentauric.com`.
   Without this, Google and phone sign-in are refused on the new address.
5. Recommended: **Vercel → Firewall** – rate-limit rule (e.g. 30 requests/minute per IP) to slow password guessing.

Set `STUDIO_HOST` only after the subdomain works, or production will answer 404 everywhere.

## Turning a lock off
Remove the environment variable and redeploy.

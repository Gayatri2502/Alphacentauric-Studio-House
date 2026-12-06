#!/usr/bin/env bash
# Runs all four Mimi workflows in a real n8n against fake platform APIs.
set -euo pipefail
cd "$(dirname "$0")"
export E2E_MEDIA="$(mktemp -d)"
chmod 777 "$E2E_MEDIA"
DC="docker compose -f docker-compose.e2e.yml"
KEY=e2e-gateway-key-0123456789
GW=http://127.0.0.1:18080
fail() { echo "FAIL: $*"; $DC logs --tail=40 gateway; exit 1; }

# --- test posts
mkdir -p "$E2E_MEDIA/inbox/a-carousel" "$E2E_MEDIA/inbox/b-text-only"
printf -- '---\nplatforms: instagram, facebook, threads, linkedin, youtube, x\ninstagram_format: carousel\nyoutube_format: short\n---\nLaunch of our CRM starter kit.\n' > "$E2E_MEDIA/inbox/a-carousel/brief.md"
printf '\xff\xd8\xff\xd9' > "$E2E_MEDIA/inbox/a-carousel/1.jpg"
printf '\x89PNG\r\n\x1a\n' > "$E2E_MEDIA/inbox/a-carousel/2.png"
head -c 2048 /dev/urandom > "$E2E_MEDIA/inbox/a-carousel/clip.mp4"
printf -- '---\nplatforms: threads, x, linkedin, facebook\npublish: auto\n---\nTip: automate your invoices.\n' > "$E2E_MEDIA/inbox/b-text-only/brief.md"
mkdir -p "$E2E_MEDIA/inbox/c-fb-error"
printf -- '---\nplatforms: facebook, threads\npublish: auto\n---\nFORCE_FB_ERROR test\n' > "$E2E_MEDIA/inbox/c-fb-error/brief.md"
chmod -R a+rwX "$E2E_MEDIA"

$DC down -v >/dev/null 2>&1 || true
$DC up -d --build
trap '$DC down -v >/dev/null 2>&1; rm -rf "$E2E_MEDIA"' EXIT
sleep 4

N() { $DC exec -T n8n n8n "$@"; }
start_n8n() { $DC exec -T -d n8n n8n start; for i in $(seq 1 90); do curl -sf http://127.0.0.1:15678/healthz/readiness >/dev/null && sleep 5 && return 0; sleep 2; done; fail "n8n did not start"; }
stop_n8n() { $DC exec -T n8n sh -c 'pkill -f "[n]8n start" || true'; sleep 3; }
# n8n 3.x seeds its encryption keys on first start; import while the server runs.
start_n8n
X() { $DC exec -T -e N8N_RUNNERS_BROKER_PORT=5680 -e N8N_PORT=5690 n8n n8n execute "$@"; }
# The helper scripts run from the repo root against this test stack.
CHK="$(mktemp -d)"
export MIMI_COMPOSE="docker compose -f test/e2e/docker-compose.e2e.yml" MIMI_N8N_URL=http://127.0.0.1:15678 MIMI_ENV="$CHK/env" MIMI_CONFIG="$CHK/config.json"
printf 'MIMI_GATEWAY_KEY=%s\nN8N_DM_WEBHOOK_SECRET=e2e-webhook-secret\nMETA_APP_SECRET=\n' "$KEY" > "$CHK/env"
ids() { N export:credentials --all --output=/tmp/ids.json >/dev/null 2>&1; $DC exec -T n8n node -e 'console.log(require("/tmp/ids.json").map(c=>c.id).sort().join(" "))'; }

echo "== 0a credential slots"
../../scripts/add-credential-slots.sh
[ "$(ids | wc -w | tr -d ' ')" = 8 ] || fail "expected 8 credential slots, got: $(ids)"
N import:credentials --input=/e2e/credentials.test.json
../../scripts/add-credential-slots.sh | grep -q 'Nothing to add' || fail "slots script should leave existing credentials alone"
N import:workflow --separate --input=/import/workflows

echo "== 0b Meta connect helper (token exchange, Page pick, ids into config)"
node -e 'const c=require("./mimi.config.json"); c.meta={pageId:"YOUR_FACEBOOK_PAGE_ID",igUserId:"YOUR_INSTAGRAM_BUSINESS_ACCOUNT_ID"}; c.linkedin.authorUrn="urn:li:person:YOUR_MEMBER_ID"; require("fs").writeFileSync(process.argv[1], JSON.stringify(c,null,2))' "$CHK/config.json"
printf 'test-app\ntest-secret\ntest-short-token\n' | GRAPH_BASE=http://127.0.0.1:19000/graph ../../scripts/connect-meta.sh > "$CHK/meta.log" 2>&1 || { cat "$CHK/meta.log"; fail "connect-meta"; }
grep -q '"pageId": "PAGE1"' "$CHK/config.json" && grep -q '"igUserId": "IG1"' "$CHK/config.json" || fail "Page and Instagram ids not written to config"
grep -qx 'META_APP_SECRET=test-secret' "$CHK/env" || fail "App secret not written to the env file"
grep -q 'Facebook DMs: missing pages_messaging' "$CHK/meta.log" || { cat "$CHK/meta.log"; fail "missing permissions not reported"; }
! grep -q 'test-page-token\|test-short-token\|test-secret' "$CHK/meta.log" || fail "a secret was printed"

echo "== 0c connection check (read-only)"
../../scripts/check-connections.sh > "$CHK/check.log" 2>&1 || { cat "$CHK/check.log"; fail "connection check"; }
cat "$CHK/check.log"
grep -q 'Instagram .*@alphacentauric.test' "$CHK/check.log" && grep -q 'Alphacentauric Test Channel' "$CHK/check.log" || fail "check output"
grep -q '"authorUrn": "urn:li:person:Mx7TestSub"' "$CHK/config.json" || fail "LinkedIn authorUrn not filled"
unset MIMI_COMPOSE MIMI_N8N_URL MIMI_ENV MIMI_CONFIG
api() { curl -sf -H "x-mimi-key: $KEY" -H 'content-type: application/json' "$@"; }
status() { api "$GW/api/posts/$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).status))'; }

echo "== 1 Trend Radar"
X --id=mimiTrendRadar01 > /tmp/e2e-1.log 2>&1 || { tail -40 /tmp/e2e-1.log; fail "trend radar"; }
api "$GW/api/trends/latest" | grep -q 'AI agents for SMBs' || fail "trend brief not saved"

echo "== 2 Draft Writer"
X --id=mimiDraftWriter1 > /tmp/e2e-2.log 2>&1 || { tail -60 /tmp/e2e-2.log; fail "draft writer"; }
[ "$(status a-carousel)" = drafted ] || fail "a-carousel should be drafted, is $(status a-carousel)"
[ "$(status b-text-only)" = approved ] || fail "b-text-only (publish: auto) should be approved"
api "$GW/api/posts/a-carousel" | grep -q 'image_seen=true' || fail "Claude did not receive the images"

echo "== approve a-carousel like the review page does"
api -X POST "$GW/api/posts/a-carousel/approve" >/dev/null

echo "== 3 Publisher"
X --id=mimiPublisher001 > /tmp/e2e-3.log 2>&1 || { tail -80 /tmp/e2e-3.log; fail "publisher"; }
api "$GW/api/posts/a-carousel" > /tmp/e2e-a.json
api "$GW/api/posts/b-text-only" > /tmp/e2e-b.json
node -e '
const a = require("/tmp/e2e-a.json"), b = require("/tmp/e2e-b.json");
for (const p of [a, b]) { console.log(p.id, p.status, JSON.stringify(Object.fromEntries(Object.entries(p.results).map(([k, v]) => [k, v.ok ? v.remoteId : "ERR " + v.error])))); }
if (a.status !== "published" || b.status !== "published") process.exit(1);
' || fail "not everything published"
api "$GW/api/posts/c-fb-error" > /tmp/e2e-c.json
node -e '
const c = require("/tmp/e2e-c.json");
console.log(c.id, c.status, "facebook error:", c.results.facebook && c.results.facebook.error);
if (c.status !== "partial" || c.results.facebook.ok || !/authorized/.test(c.results.facebook.error) || !c.results.threads.ok) process.exit(1);
' || fail "a failing platform must be reported with its error while others still publish"

curl -s http://127.0.0.1:19000/calls > /tmp/e2e-calls.json
node -e '
const calls = require("/tmp/e2e-calls.json");
const probes = calls.filter(c => c.probe).map(c => c.probe);
const bad = probes.filter(p => p.status !== 200);
console.log("Meta/Threads fetched", probes.length, "public media URLs,", bad.length, "failed");
if (bad.length || !probes.length) process.exit(1);
const carousel = calls.find(c => c.body && c.body.media_type === "CAROUSEL");
if (!carousel || carousel.body.children.split(",").length !== 3) { console.log("carousel children wrong", carousel && carousel.body); process.exit(1); }
const tags = (carousel.body.caption.match(/#/g) || []).length;
if (tags !== 5) { console.log("expected 5 hashtags, got", tags); process.exit(1); }
const tweet = calls.find(c => c.path === "/x/2/tweets");
if (/http/.test(tweet.body.text)) { console.log("link leaked into X post"); process.exit(1); }
const li = calls.find(c => c.path.startsWith("/linkedin/upload/"));
if (!li || li.bytes !== 4) { console.log("LinkedIn image bytes not uploaded", li && li.bytes); process.exit(1); }
const yt = calls.find(c => c.path === "/youtube/session/abc");
if (!yt || yt.bytes !== 2048) { console.log("YouTube video bytes not uploaded", yt && yt.bytes); process.exit(1); }
const ytInit = calls.find(c => c.path === "/youtube/videos");
if (!/#Shorts/.test(ytInit.body.snippet.title) || ytInit.body.status.privacyStatus !== "private") { console.log("YouTube metadata wrong", ytInit.body); process.exit(1); }
console.log("platform payload checks passed");
' || fail "payload checks"

echo "== 4 DM Auto-Reply (n8n server + signed Meta webhook through the gateway)"
N publish:workflow --id=mimiDmAutoReply1 >/dev/null
stop_n8n; start_n8n
sleep 5
curl -s http://127.0.0.1:19000/reset >/dev/null
send_dm() {
  local body="$1"
  local sig="sha256=$(printf '%s' "$body" | openssl dgst -sha256 -hmac e2e-app-secret | sed 's/^.*= //')"
  curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -H "x-hub-signature-256: $sig" -d "$body" http://127.0.0.1:18081/meta/webhook
}
code=$(send_dm '{"object":"instagram","entry":[{"id":"IG1","time":1,"messaging":[{"sender":{"id":"U1"},"recipient":{"id":"IG1"},"timestamp":1,"message":{"mid":"m1","text":"Hi! What do you sell?"}}]}]}')
[ "$code" = 200 ] || fail "webhook returned $code"
code=$(send_dm '{"object":"page","entry":[{"id":"PAGE1","time":1,"messaging":[{"sender":{"id":"U2"},"recipient":{"id":"PAGE1"},"timestamp":1,"message":{"mid":"m2","text":"What is the price for a custom CRM?"}}]}]}')
send_dm '{"object":"instagram","entry":[{"id":"IG1","time":1,"messaging":[{"sender":{"id":"IG1"},"recipient":{"id":"U1"},"timestamp":1,"message":{"mid":"m3","text":"echo","is_echo":true}}]}]}' >/dev/null
bad=$(curl -s -o /dev/null -w '%{http_code}' -H 'content-type: application/json' -H 'x-hub-signature-256: sha256=forged' -d '{"object":"page"}' http://127.0.0.1:18081/meta/webhook)
[ "$bad" = 401 ] || fail "forged webhook accepted ($bad)"
sleep 8
curl -s http://127.0.0.1:19000/calls > /tmp/e2e-dm.json
node -e '
const calls = require("/tmp/e2e-dm.json").filter(c => c.path === "/graph/PAGE1/messages");
console.log("DM replies sent:", calls.map(c => c.body.recipient.id + ": " + c.body.message.text));
if (calls.length !== 2) process.exit(1);
' || fail "expected exactly 2 DM replies (echo must be ignored)"
api "$GW/api/dm/handoffs" | grep -q 'facebook:U2' || fail "price question should be handed to a human"
echo
echo "ALL E2E CHECKS PASSED"

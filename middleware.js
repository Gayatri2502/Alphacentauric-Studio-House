// Vercel Routing Middleware: runs before every request to this project on Vercel.
// (Local `npm run dev` does not run it.)
//
// Two optional locks, both switched on by environment variables set in the
// Vercel project (never written in this public repo):
//
// STUDIO_HOST            the private subdomain, e.g. "something.alphacentauric.com".
//                        In production, any other address (such as this project's
//                        *.vercel.app URL) gets a plain 404, so there is one way in.
//                        Preview deployments are not affected.
// STUDIO_GATE_USER       a browser username/password prompt in front of the app,
// STUDIO_GATE_PASSWORD   so strangers and bots cannot even load its code.
//
// The real protection is still the app's own sign-in and the Firestore rules.
import { next } from "@vercel/functions";

const PRIVATE = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow, noarchive",
};

const notFound = () =>
  new Response("Not found", { status: 404, headers: { ...PRIVATE, "content-type": "text/plain; charset=utf-8" } });

const askForPassword = () =>
  new Response("Authentication required", {
    status: 401,
    headers: { ...PRIVATE, "www-authenticate": 'Basic realm="Private", charset="UTF-8"' },
  });

// Compare without revealing how many characters matched.
function sameText(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function passesGate(request) {
  const user = process.env.STUDIO_GATE_USER;
  const password = process.env.STUDIO_GATE_PASSWORD;
  if (!user || !password) return true;
  const header = request.headers.get("authorization") || "";
  if (!header.startsWith("Basic ")) return false;
  let decoded = "";
  try {
    decoded = atob(header.slice(6));
  } catch {
    return false;
  }
  const split = decoded.indexOf(":");
  if (split < 0) return false;
  const userOk = sameText(decoded.slice(0, split), user);
  const passOk = sameText(decoded.slice(split + 1), password);
  return userOk && passOk;
}

export default function middleware(request) {
  const host = (process.env.STUDIO_HOST || "").trim().toLowerCase();
  if (host && process.env.VERCEL_ENV === "production") {
    const requested = new URL(request.url).hostname.toLowerCase();
    if (requested !== host) return notFound();
  }
  if (!passesGate(request)) return askForPassword();
  return next();
}

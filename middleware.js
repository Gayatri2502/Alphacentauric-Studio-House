// Vercel Routing Middleware: runs before every request to this project on Vercel.
// (Local `npm run dev` does not run it.)
//
// Purpose: make the website's private path the ONLY way in.
// The website (alphacentauric.com) forwards its private studio path to this
// project and adds the header `x-studio-proxy-secret`. A visitor who opens this
// project's own *.vercel.app address directly has no such header, so they get a
// plain 404 and never see the app code or the private path.
//
// Setup: set STUDIO_PROXY_SECRET in this Vercel project AND the same value in the
// website's Vercel project. While it is unset, this check is skipped so the
// current deployment keeps working.
import { next } from "@vercel/functions";

const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });

// Compare without leaking how many characters matched (timing-safe enough for this use).
function sameSecret(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default function middleware(request) {
  const secret = process.env.STUDIO_PROXY_SECRET;
  if (!secret) return next();
  if (!sameSecret(request.headers.get("x-studio-proxy-secret"), secret)) return notFound();
  return next();
}

// Parses a post folder's brief.md.
//
// Format (front matter is optional; every key has a default):
//
//   ---
//   platforms: instagram, facebook, threads, linkedin, youtube, x
//   instagram_format: post        # post | reel | story | carousel
//   youtube_format: short         # video | short
//   publish: review               # review (default) | auto
//   niche: AI tools for small businesses
//   link: https://alphacentauric.com
//   ---
//   Free text: what this post is about, offer, audience, tone notes...

export const ALL_PLATFORMS = ['instagram', 'facebook', 'threads', 'linkedin', 'youtube', 'x'];
const IG_FORMATS = ['post', 'reel', 'story', 'carousel'];
const YT_FORMATS = ['video', 'short'];

export function parseBrief(text, defaults = {}) {
  const raw = String(text ?? '').replace(/^﻿/, '');
  const meta = {};
  let body = raw;
  const fm = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
  if (fm) {
    body = raw.slice(fm[0].length);
    for (const line of fm[1].split(/\r?\n/)) {
      const clean = line.replace(/\s+#.*$/, '').trim();
      if (!clean || clean.startsWith('#')) continue;
      const idx = clean.indexOf(':');
      if (idx === -1) continue;
      const key = clean.slice(0, idx).trim().toLowerCase().replace(/[\s-]+/g, '_');
      meta[key] = clean.slice(idx + 1).trim();
    }
  }

  const warnings = [];
  const platformsRaw = meta.platforms ?? defaults.platforms ?? ALL_PLATFORMS.join(',');
  const requested = String(platformsRaw)
    .split(/[,\s]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean)
    .map((p) => (p === 'twitter' ? 'x' : p === 'fb' ? 'facebook' : p === 'ig' ? 'instagram' : p));
  const platforms = [...new Set(requested.filter((p) => ALL_PLATFORMS.includes(p)))];
  for (const p of requested) if (!ALL_PLATFORMS.includes(p)) warnings.push(`Unknown platform "${p}" ignored`);

  let instagramFormat = (meta.instagram_format ?? 'post').toLowerCase();
  if (!IG_FORMATS.includes(instagramFormat)) {
    warnings.push(`instagram_format "${instagramFormat}" unknown, using "post"`);
    instagramFormat = 'post';
  }
  let youtubeFormat = (meta.youtube_format ?? 'short').toLowerCase();
  if (!YT_FORMATS.includes(youtubeFormat)) {
    warnings.push(`youtube_format "${youtubeFormat}" unknown, using "short"`);
    youtubeFormat = 'short';
  }
  const publish = (meta.publish ?? defaults.publish ?? 'review').toLowerCase() === 'auto' ? 'auto' : 'review';

  return {
    platforms,
    instagramFormat,
    youtubeFormat,
    publish,
    niche: meta.niche ?? defaults.niche ?? '',
    link: meta.link ?? '',
    context: body.trim(),
    extra: Object.fromEntries(
      Object.entries(meta).filter(
        ([k]) => !['platforms', 'instagram_format', 'youtube_format', 'publish', 'niche', 'link'].includes(k),
      ),
    ),
    warnings,
  };
}

// Checks that the media in the folder can actually be posted on each platform.
// Returns { ok: string[], skipped: {platform, reason}[] }.
export function planPlatforms(brief, media) {
  const images = media.filter((m) => m.kind === 'image');
  const videos = media.filter((m) => m.kind === 'video');
  const ok = [];
  const skipped = [];
  for (const p of brief.platforms) {
    switch (p) {
      case 'instagram':
        if (brief.instagramFormat === 'reel' && !videos.length) skipped.push({ platform: p, reason: 'Reel needs a video file' });
        else if (brief.instagramFormat === 'carousel' && images.length + videos.length < 2) skipped.push({ platform: p, reason: 'Carousel needs 2+ media files' });
        else if (!images.length && !videos.length) skipped.push({ platform: p, reason: 'Instagram needs an image or video' });
        else ok.push(p);
        break;
      case 'youtube':
        if (!videos.length) skipped.push({ platform: p, reason: 'YouTube needs a video file' });
        else ok.push(p);
        break;
      default:
        ok.push(p); // facebook, threads, linkedin, x can post text-only
    }
  }
  return { ok, skipped };
}

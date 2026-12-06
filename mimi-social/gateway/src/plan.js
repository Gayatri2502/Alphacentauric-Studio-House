// Turns an approved post (brief + media + Mimi's drafts) into one publish job
// per platform. n8n executes the jobs; all platform rules live here so they can
// be unit-tested without calling any real API.

export const LIMITS = {
  instagramCaption: 2200,
  instagramHashtags: 5, // Instagram caps hashtags at 5 per post/reel since Dec 2025
  threadsText: 500,
  xText: 280,
  linkedinCommentary: 3000,
  facebookMessage: 5000,
  youtubeTitle: 100,
  youtubeDescription: 5000,
  youtubeTagsChars: 500,
  carouselItems: 10,
};

export function normaliseHashtags(tags, max) {
  const out = [];
  for (const t of Array.isArray(tags) ? tags : []) {
    const clean = String(t).replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (clean && !out.some((o) => o.toLowerCase() === clean.toLowerCase())) out.push(clean);
  }
  return out.slice(0, max).map((t) => `#${t}`);
}

export function truncate(text, max) {
  const s = String(text ?? '').trim();
  if ([...s].length <= max) return s;
  return [...s].slice(0, max - 1).join('').trimEnd() + '…';
}

// X counts every URL as 23 characters; approximate the rest by code points.
export function xLength(text) {
  return [...String(text).replace(/https?:\/\/\S+/g, 'x'.repeat(23))].length;
}

function stripHashtagsFromCaption(caption) {
  // Keep inline hashtags out of the body so the 5-tag limit is respected.
  return String(caption ?? '').replace(/(^|\s)#[\p{L}\p{N}_]+/gu, '$1').replace(/[ \t]{2,}/g, ' ').trim();
}

export function buildJobs({ post, publicBaseUrl, adminBaseUrl, config = {} }) {
  const { brief, media, drafts } = post;
  if (!drafts) throw new Error('Post has no drafts');
  const token = post.token;
  const images = media.filter((m) => m.kind === 'image');
  const videos = media.filter((m) => m.kind === 'video');
  const pub = (m) => `${publicBaseUrl.replace(/\/$/, '')}/m/${token}/${encodeURIComponent(m.name)}`;
  const local = (m) => `${adminBaseUrl.replace(/\/$/, '')}/api/posts/${encodeURIComponent(post.id)}/file/${encodeURIComponent(m.name)}`;
  const jobs = [];

  for (const platform of post.plan.ok) {
    const d = drafts[platform] ?? {};
    switch (platform) {
      case 'instagram': {
        const tags = normaliseHashtags(d.hashtags, LIMITS.instagramHashtags);
        const body = stripHashtagsFromCaption(d.caption);
        const caption = truncate([body, tags.join(' ')].filter(Boolean).join('\n\n'), LIMITS.instagramCaption);
        const fmt = brief.instagramFormat;
        if (fmt === 'carousel') {
          const items = [...images, ...videos].slice(0, LIMITS.carouselItems);
          jobs.push({
            platform,
            kind: 'carousel',
            caption,
            children: items.map((m) => ({ mediaType: m.kind === 'video' ? 'VIDEO' : 'IMAGE', url: pub(m) })),
          });
        } else if (fmt === 'story') {
          const m = videos[0] ?? images[0];
          jobs.push({ platform, kind: 'story', mediaType: 'STORIES', isVideo: m.kind === 'video', url: pub(m), caption: '' });
        } else if (fmt === 'reel' || (!images.length && videos.length)) {
          // Feed videos are published as Reels on Instagram.
          jobs.push({ platform, kind: 'reel', mediaType: 'REELS', isVideo: true, url: pub(videos[0]), caption, shareToFeed: true });
        } else {
          jobs.push({ platform, kind: 'image', mediaType: 'IMAGE', isVideo: false, url: pub(images[0]), caption, altText: d.alt_text ?? '' });
        }
        break;
      }
      case 'facebook': {
        const message = truncate(d.message ?? d.caption ?? brief.context, LIMITS.facebookMessage);
        if (videos.length) jobs.push({ platform, kind: 'video', url: pub(videos[0]), message });
        else if (images.length) jobs.push({ platform, kind: 'photo', url: pub(images[0]), message });
        else jobs.push({ platform, kind: 'text', message, link: brief.link || undefined });
        break;
      }
      case 'threads': {
        const text = truncate(d.text ?? '', LIMITS.threadsText);
        if (images.length) jobs.push({ platform, kind: 'image', mediaType: 'IMAGE', url: pub(images[0]), text });
        else if (videos.length) jobs.push({ platform, kind: 'video', mediaType: 'VIDEO', url: pub(videos[0]), text });
        else jobs.push({ platform, kind: 'text', mediaType: 'TEXT', text });
        break;
      }
      case 'linkedin': {
        const commentary = truncate(d.commentary ?? '', LIMITS.linkedinCommentary);
        if (images.length) jobs.push({ platform, kind: 'image', commentary, fileUrl: local(images[0]), mime: images[0].mime, title: truncate(d.image_title ?? brief.niche ?? 'Alphacentauric', 200) });
        else jobs.push({ platform, kind: 'text', commentary, note: videos.length ? 'LinkedIn video upload is not in v1; posted as text' : undefined });
        break;
      }
      case 'youtube': {
        const isShort = brief.youtubeFormat === 'short';
        let title = truncate(d.title ?? brief.niche ?? 'Alphacentauric', LIMITS.youtubeTitle - (isShort ? 8 : 0));
        if (isShort && !/#shorts/i.test(title)) title = `${title} #Shorts`;
        const description = truncate([d.description ?? '', brief.link].filter(Boolean).join('\n\n'), LIMITS.youtubeDescription);
        const tags = [];
        let chars = 0;
        for (const t of Array.isArray(d.tags) ? d.tags : []) {
          const clean = String(t).replace(/[<>]/g, '').trim();
          if (!clean || chars + clean.length + 1 > LIMITS.youtubeTagsChars) continue;
          tags.push(clean);
          chars += clean.length + 1;
        }
        jobs.push({
          platform,
          kind: isShort ? 'short' : 'video',
          fileUrl: local(videos[0]),
          fileName: videos[0].name,
          mime: videos[0].mime,
          title,
          description,
          tags,
          categoryId: String(config.youtube?.categoryId ?? '28'),
          privacyStatus: config.youtube?.privacyStatus ?? 'private',
        });
        break;
      }
      case 'x': {
        let text = String(d.text ?? '').trim();
        // A link in a post costs ~13x more on X's pay-per-use API; drop links unless allowed.
        if (!config.x?.allowLinks) text = text.replace(/https?:\/\/\S+/g, '').replace(/\s{2,}/g, ' ').trim();
        if (xLength(text) > LIMITS.xText) {
          const chars = [...text];
          while (chars.length && xLength(chars.join('') + '…') > LIMITS.xText) chars.pop();
          text = chars.join('').trimEnd() + '…';
        }
        jobs.push({ platform, kind: 'text', text });
        break;
      }
    }
  }
  return jobs.map((j) => ({ postId: post.id, ...j }));
}

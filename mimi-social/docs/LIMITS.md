# What the platforms really allow (and what I could not verify)

Written 2026-12-06. Platform rules change often; re-check the linked docs before you invest time.
"Verified" = I read it on the official page during this build. "Unverified" = from memory or inferred.

## Hard limits you cannot automate around

| Topic | Fact | Source / confidence |
|---|---|---|
| **LinkedIn DMs** | The Messages API says: "Usage of this API is restricted to approved partners". It also requires every message to be tied to a member action and forbids automated or scheduled sends. A normal developer app cannot auto-reply to DMs. | [LinkedIn Messages API](https://learn.microsoft.com/en-us/linkedin/shared/integrations/communications/messages). Verified. |
| **Meta DM window** | You can reply only after the person messaged you, normally within 24 hours (up to 7 days after a Click-to-Direct ad). A "Human Agent" tag allows manual replies for 7 days. | [Instagram messaging API](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api), [Messenger policy](https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy). Verified. |
| **Automated DM disclosure** | Meta's policy says automated chats must disclose they are automated where law requires it, and recommends it everywhere. Mimi's first reply always says she is an AI assistant. | Messenger policy page. Verified. |
| **DM webhooks need a public URL** | Meta sends incoming DMs to a web address. Your computer is private, so you need a tunnel (Cloudflare Tunnel in `docker-compose.yml`) and your computer must be on to receive DMs. Missed webhooks are not guaranteed to be replayed. | General Meta behaviour. Medium confidence on the replay part. |
| **Media must be public** | Instagram "cURLs" your media URL at publish time, so it must be on a public server. Mimi exposes only approved posts' files under unguessable links. | [Content publishing](https://developers.facebook.com/documentation/instagram-platform/content-publishing). Verified. |
| **Threads app access** | Without "advanced access" for `threads_content_publish` you can post only for Threads *testers* of your app. Fine for your own account. | [Threads posts](https://developers.facebook.com/documentation/threads/posts). Verified. |
| **Instagram needs a professional account** | Business or Creator account. Personal accounts cannot publish through the API. | Content publishing page. Verified. |
| **Instagram hashtags** | Instagram now caps hashtags at 5 per post/reel. Mimi enforces 5. | Several news reports from Dec 2025 (e.g. [Business Today](https://www.businesstoday.in/technology/news/story/no-more-hashtag-stuffing-instagram-limits-hashtag-usage-to-just-5-per-reel-and-post-507444-2025-12-19)); not confirmed on a Meta page. Medium confidence. |
| **YouTube upload quota** | `videos.insert` costs 1 unit and the default limit is 100 uploads per day. | [Quota cost page](https://developers.google.com/youtube/v3/determine_quota_cost). Verified. |
| **YouTube unverified projects** | A third-party article says videos uploaded by an *unverified* API project are locked to private and you must pass YouTube's compliance audit. Mimi uploads as `private` by default for this reason. | Only a secondary source, official page blocked my fetch. Medium confidence. Test with one video first. |
| **X API is paid** | Pay-per-use: $0.015 per post, $0.20 per post containing a URL. You buy credits first. Mimi removes links from X posts unless `x.allowLinks` is true. | [docs.x.com pricing](https://docs.x.com/x-api/getting-started/pricing). Verified. |

## Things that work but have a catch

- **Meta app review.** Using your own accounts while your Meta app is in *Development* mode usually works without app review if you are the app's admin. Going further (other people's accounts) needs review. I believe this from experience but did not verify it on a current page. **Unverified.**
- **Instagram Stories.** The API accepts `media_type=STORIES` ([IG User Media](https://developers.facebook.com/documentation/instagram-platform/instagram-graph-api/reference/ig-user/media)), but stories cannot have captions, stickers, links or music through the API. Mimi posts the raw image or video only.
- **Instagram publish limit.** The page says 100 API posts per 24 hours in one place and 50 in another. Check `GET /<IG_ID>/content_publishing_limit`. You will not hit either.
- **Tokens expire.** Threads long-lived tokens last about 60 days and must be refreshed (from memory, **unverified**; the page I fetched did not say). **Mimi does not refresh tokens yet.** Put a calendar reminder every 50 days until a refresh workflow is added. Facebook Page tokens derived from a long-lived user token normally do not expire (from memory, unverified).
- **"Ask them to follow" in DMs.** I found no Meta rule that forbids it. The risk is that repeated unsolicited promotion looks like spam and can get your account limited. Mimi asks **once per person per 30 days**, only as a reply to someone who messaged first, never pressures, and stops replying after 5 automated replies per day.
- **Shorts.** YouTube decides what is a Short from the video itself (vertical, short). Mimi adds `#Shorts` to the title as a hint, but a wide or long video will be a normal video.
- **LinkedIn video.** Not in this version; a post with only a video is published as text.
- **Videos are not "seen" by Mimi.** Claude receives your photos (up to 3, under 3.7 MB each) but not videos. Describe videos in `brief.md`.

## Request shapes I could not confirm on an official page (test with your first post)

1. Facebook Page **photo** post with a `message` field. The Pages posts doc only lists `url` for `/photos`.
2. Facebook Page **video** post with `file_url` and `description` (the doc pointed to a different page I did not read).
3. LinkedIn **image upload**: the `initializeUpload` response shape (`value.uploadUrl`, `value.image`) is from general knowledge of the Images API.
4. YouTube **resumable upload** headers are the standard Google pattern but were not read from the page.
5. Threads host: docs say both `graph.threads.com` and `graph.threads.net` work. Mimi uses `.net`; change `endpoints.threads` if one fails.

If a platform rejects a post, the review page shows the platform's own error message for that platform, and the other platforms still publish (status becomes `partial`). That was tested.

## Honest business view

- **Six platforms at once is too many for a one-person studio.** Each one is a separate approval process, token lifecycle and failure mode. Start with **Instagram + Facebook + LinkedIn** (all driven by what you already have: Meta and LinkedIn pages), add Threads next, and treat X and YouTube as later steps: X costs money per post, YouTube may need an audit.
- **Automation does not create demand.** The valuable part is the *brief*: real screenshots, real product facts, a clear offer. Mimi amplifies that; she cannot replace it. Check for results in weeks, not days.
- **Trend research is web research, not analytics.** No public API tells you "what is viral on Instagram right now". The Trend Radar reads articles and posts the web search finds. Treat it as input, not as a guarantee of virality.
- **Your buyers are on LinkedIn and in search, not necessarily Instagram.** For selling templates and SaaS kits to US/UK/EU small businesses, LinkedIn and YouTube (tutorials) usually beat Instagram. Consider making LinkedIn your primary channel.
- **Suggested first experiment (2 weeks):** 3 posts a week on LinkedIn + Instagram + Facebook, each linking to one product page, and count clicks and inbound DMs. Decide on X and YouTube after that.

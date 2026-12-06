// Rules that keep lead search and outreach lawful and polite.
// Not legal advice: see README "Lawful outreach" and have the footer checked.

// Sites we never take leads from (LinkedIn is excluded by the owner's brief and its terms),
// plus directories, marketplaces and social networks where contacts are not the company's own.
export const BLOCKED_DOMAINS = [
  'linkedin.com', 'facebook.com', 'instagram.com', 'x.com', 'twitter.com', 'tiktok.com', 'youtube.com',
  'yelp.com', 'yell.com', 'wikipedia.org', 'reddit.com', 'quora.com', 'medium.com', 'glassdoor.com',
  'indeed.com', 'crunchbase.com', 'zoominfo.com', 'apollo.io', 'rocketreach.co', 'clutch.co',
  'upwork.com', 'fiverr.com', 'amazon.com', 'google.com', 'maps.google.com', 'tripadvisor.com',
  'trustpilot.com', 'bbb.org', 'yellowpages.com', 'angi.com', 'thumbtack.com', 'houzz.com',
  'pinterest.com', 'github.com', 'forbes.com', 'nytimes.com', 'bbc.co.uk',
];

// Only shared business inboxes, never a named person's address.
const ROLE_LOCALPARTS = ['info', 'hello', 'contact', 'enquiries', 'inquiries', 'sales', 'office', 'admin', 'team', 'support', 'reception', 'studio', 'mail', 'hi'];

export function domainOf(url) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function isBlockedDomain(domain) {
  return BLOCKED_DOMAINS.some((b) => domain === b || domain.endsWith(`.${b}`));
}

// Pull role-based emails on the company's own domain from page text.
export function roleEmailsFor(domain, text) {
  const found = new Set();
  const re = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
  for (const m of String(text).matchAll(re)) {
    const email = m[0].toLowerCase().replace(/\.+$/, '');
    const [local, host] = email.split('@');
    if (!(host === domain || host.endsWith(`.${domain}`))) continue;
    if (!ROLE_LOCALPARTS.includes(local)) continue;
    found.add(email);
  }
  return [...found];
}

export function isSuppressed(suppressed, email) {
  const e = String(email ?? '').toLowerCase();
  const d = e.split('@')[1] ?? '';
  return suppressed.has(e) || (d && suppressed.has(d));
}

// CAN-SPAM: identify as an ad/commercial message, valid postal address, clear opt-out.
// UK PECR: corporate subscribers only (no sole traders), identify sender, opt-out.
export function outreachFooter(sender) {
  return [
    '',
    '—',
    `${sender.name ? `${sender.name}, ` : ''}${sender.company}`,
    sender.postalAddress,
    sender.website,
    '',
    'This is a one-off business introduction (a commercial message). If you would rather not hear from us, reply "unsubscribe" or "no thanks" and we will not contact you again.',
  ].join('\n');
}

export function canDraftOutreach(sender) {
  if (!sender.postalAddress || sender.postalAddress.trim().length < 10) {
    return 'SENDER_POSTAL_ADDRESS is not set. US law (CAN-SPAM) requires a postal address in every commercial email, so no outreach drafts were created.';
  }
  return null;
}

// Light checks on AI-written copy before a human ever sees it.
export function lintOutreach({ subject, body }) {
  const problems = [];
  if (!subject || subject.length > 90) problems.push('subject missing or too long');
  if (/^(re|fw|fwd):/i.test(subject ?? '')) problems.push('subject pretends to be a reply or forward');
  if (!body || body.length < 200) problems.push('body too short');
  if (body && body.length > 1800) problems.push('body too long');
  if (/\b(guarantee[ds]?|100%|risk[- ]free|act now|limited time)\b/i.test(`${subject} ${body}`)) problems.push('pushy or misleading wording');
  if (/\[(name|company|your name)\]|\{\{|lorem/i.test(body ?? '')) problems.push('placeholder left in text');
  return problems;
}

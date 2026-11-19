// Small text helpers shared by renderer, main and MCP.

/**
 * Fuzzy score of `query` against `text`. Higher is better, null if it does not match.
 * Prefers prefix and word-start matches, then contiguous substrings, then subsequences.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const t = text.toLowerCase();
  if (t === q) return 1000;
  if (t.startsWith(q)) return 800 - t.length;
  const idx = t.indexOf(q);
  if (idx > 0) {
    const atWord = /[\s\-_./\\]/.test(t[idx - 1]);
    return (atWord ? 600 : 400) - idx;
  }
  // Subsequence match
  let ti = 0;
  let score = 200;
  let prev = -2;
  for (const ch of q) {
    const found = t.indexOf(ch, ti);
    if (found === -1) return null;
    if (found !== prev + 1) score -= 5;
    prev = found;
    ti = found + 1;
  }
  return score - t.length * 0.1;
}

/** Ensures a link has a protocol so it can be opened. Returns null for unsupported links. */
export function normalizeUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return null; // other schemes (javascript:, file:) are not opened
  if (/^[\w-]+(\.[\w-]+)+/.test(v)) return `https://${v}`;
  return null;
}

/** "https://www.figma.com/file/abc" -> "figma.com/file/abc" */
export function prettyUrl(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/$/, '');
}

export function todayIso(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Well-known services by host, so a pasted link gets a proper name. */
const KNOWN_SERVICES: [host: RegExp, name: string][] = [
  [/(^|\.)figma\.com$/, 'Figma'],
  [/(^|\.)supabase\.(co|com)$/, 'Supabase'],
  [/(^|\.)firebase\.google\.com$|(^|\.)console\.firebase\.google\.com$/, 'Firebase'],
  [/(^|\.)neon\.tech$/, 'Neon'],
  [/(^|\.)planetscale\.com$/, 'PlanetScale'],
  [/(^|\.)convex\.dev$/, 'Convex'],
  [/(^|\.)sanity\.io$/, 'Sanity'],
  [/(^|\.)vercel\.com$/, 'Vercel'],
  [/(^|\.)netlify\.(com|app)$/, 'Netlify'],
  [/(^|\.)cloudflare\.com$/, 'Cloudflare'],
  [/(^|\.)railway\.(app|com)$/, 'Railway'],
  [/(^|\.)render\.com$/, 'Render'],
  [/(^|\.)fly\.io$/, 'Fly.io'],
  [/(^|\.)github\.com$/, 'GitHub'],
  [/(^|\.)gitlab\.com$/, 'GitLab'],
  [/(^|\.)linear\.app$/, 'Linear'],
  [/youtrack/, 'YouTrack'],
  [/(^|\.)atlassian\.net$/, 'Jira'],
  [/(^|\.)trello\.com$/, 'Trello'],
  [/(^|\.)notion\.(so|site)$/, 'Notion'],
  [/(^|\.)stripe\.com$/, 'Stripe'],
  [/(^|\.)sentry\.io$/, 'Sentry'],
  [/(^|\.)posthog\.com$/, 'PostHog'],
  [/(^|\.)expo\.dev$/, 'Expo'],
  [/(^|\.)play\.google\.com$/, 'Google Play'],
  [/(^|\.)appstoreconnect\.apple\.com$/, 'App Store Connect'],
  [/(^|\.)claude\.ai$/, 'Claude'],
];

export function hostOf(raw: string): string | null {
  const url = normalizeUrl(raw);
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return null;
  }
}

/** "https://www.figma.com/design/…" -> "Figma"; null for unknown hosts. */
export function serviceNameFromUrl(raw: string): string | null {
  const host = hostOf(raw);
  if (!host) return null;
  return KNOWN_SERVICES.find(([re]) => re.test(host))?.[1] ?? null;
}

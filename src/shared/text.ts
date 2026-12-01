// Small text helpers shared by renderer, main and MCP.
import type { Environment, ServiceType } from './types';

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
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(v)) return `http://${v}`;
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

/** Well-known services by host, so a pasted link gets a proper name. */
const KNOWN_SERVICES: [host: RegExp, name: string, type: ServiceType][] = [
  [/(^|\.)figma\.com$/, 'Figma', 'design'],
  [/(^|\.)supabase\.(co|com)$/, 'Supabase', 'database'],
  [/(^|\.)firebase\.google\.com$|(^|\.)console\.firebase\.google\.com$/, 'Firebase', 'database'],
  [/(^|\.)neon\.tech$/, 'Neon', 'database'],
  [/(^|\.)planetscale\.com$/, 'PlanetScale', 'database'],
  [/(^|\.)convex\.dev$/, 'Convex', 'database'],
  [/(^|\.)sanity\.io$/, 'Sanity', 'database'],
  [/(^|\.)vercel\.(com|app)$/, 'Vercel', 'hosting'],
  [/(^|\.)netlify\.(com|app)$/, 'Netlify', 'hosting'],
  [/(^|\.)cloudflare\.com$/, 'Cloudflare', 'hosting'],
  [/(^|\.)railway\.(app|com)$/, 'Railway', 'hosting'],
  [/(^|\.)render\.com$/, 'Render', 'hosting'],
  [/(^|\.)fly\.io$/, 'Fly.io', 'hosting'],
  [/(^|\.)github\.com$/, 'GitHub', 'repository'],
  [/(^|\.)gitlab\.com$/, 'GitLab', 'repository'],
  [/(^|\.)linear\.app$/, 'Linear', 'tracker'],
  [/youtrack/, 'YouTrack', 'tracker'],
  [/(^|\.)atlassian\.net$/, 'Jira', 'tracker'],
  [/(^|\.)trello\.com$/, 'Trello', 'tracker'],
  [/(^|\.)notion\.(so|site)$/, 'Notion', 'docs'],
  [/(^|\.)stripe\.com$/, 'Stripe', 'payments'],
  [/(^|\.)sentry\.io$/, 'Sentry', 'analytics'],
  [/(^|\.)posthog\.com$/, 'PostHog', 'analytics'],
  [/(^|\.)expo\.dev$/, 'Expo', 'hosting'],
  [/(^|\.)play\.google\.com$/, 'Google Play', 'hosting'],
  [/(^|\.)appstoreconnect\.apple\.com$/, 'App Store Connect', 'hosting'],
  [/(^|\.)claude\.ai$/, 'Claude', 'other'],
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
  return knownService(raw)?.[1] ?? null;
}

/** "https://www.figma.com/design/…" -> "design"; null for unknown hosts. */
export function serviceTypeFromUrl(raw: string): ServiceType | null {
  return knownService(raw)?.[2] ?? null;
}

function knownService(raw: string) {
  const host = hostOf(raw);
  return host ? KNOWN_SERVICES.find(([re]) => re.test(host)) : undefined;
}

/** A project link's environment follows from its name, so it is not stored. */
export function linkEnvironment(name: string): Environment {
  if (/\b(prod|production|live)\b/i.test(name)) return 'production';
  if (/\b(stage|staging|preview|dev|test|beta)\b/i.test(name)) return 'staging';
  return 'other';
}

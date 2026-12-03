// Link previews for services and the production link: title, icon and Open Graph image read from the page itself.
// Only the page the user linked (and its icon/image) is requested: no third-party favicon or unfurl services.
// Results are a cache, not data: kept in memory and in a small JSON file next to the DB, never in SQLite.
import fs from 'node:fs';
import path from 'node:path';
import { normalizeUrl } from '../shared/text';
import type { LinkPreview } from '../shared/types';

const TTL_MS = 7 * 24 * 3600_000;
const FAIL_TTL_MS = 30 * 60_000;
const MAX_HTML = 768 * 1024;
const MAX_ICON = 128 * 1024;
const MAX_IMAGE = 700 * 1024;
const MAX_ENTRIES = 300;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Projectory';

type Entry = { at: number; value: LinkPreview | null };

export function createLinkPreviews(cacheFile: string) {
  const cache = new Map<string, Entry>();
  const inflight = new Map<string, Promise<LinkPreview | null>>();
  try {
    const saved = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as Record<string, Entry>;
    for (const [k, v] of Object.entries(saved)) if (v.value && Date.now() - v.at < TTL_MS) cache.set(k, v);
  } catch {
    /* no cache yet */
  }

  let saveTimer: NodeJS.Timeout | undefined;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const entries = [...cache.entries()]
        .filter(([, v]) => v.value)
        .sort((a, b) => b[1].at - a[1].at)
        .slice(0, MAX_ENTRIES);
      try {
        fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
        fs.writeFileSync(cacheFile, JSON.stringify(Object.fromEntries(entries)));
      } catch {
        /* a cache is optional */
      }
    }, 1500);
  };

  return async function getPreview(raw: string): Promise<LinkPreview | null> {
    const url = normalizeUrl(raw);
    if (!url) return null;
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < (hit.value ? TTL_MS : FAIL_TTL_MS)) return hit.value;
    let job = inflight.get(url);
    if (!job) {
      job = fetchPreview(url)
        .catch(() => null)
        .then((value) => {
          cache.set(url, { at: Date.now(), value });
          inflight.delete(url);
          if (value) persist();
          return value;
        });
      inflight.set(url, job);
    }
    return job;
  };
}

async function get(url: string, accept: string, timeoutMs = 8000): Promise<Response> {
  return fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': UA, Accept: accept, 'Accept-Language': 'en' },
  });
}

async function readCapped(res: Response, max: number): Promise<Uint8Array | null> {
  const len = Number(res.headers.get('content-length') || 0);
  if (len > max) return null;
  const reader = res.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel();
      // HTML: the head is all we need; images: too big, skip.
      if (max === MAX_HTML) break;
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(Math.min(total, max));
  let off = 0;
  for (const c of chunks) {
    out.set(c.subarray(0, out.length - off), off);
    off += c.length;
    if (off >= out.length) break;
  }
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  laquo: '«',
  raquo: '»',
  hellip: '…',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi))
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? '';
  return out;
}

export interface ParsedHead {
  title: string;
  description: string;
  siteName: string;
  image: string | null;
  icons: string[];
}

/** Extracts title, description, site name, OG image and icon candidates from an HTML head. */
export function parseHead(html: string, base: string): ParsedHead {
  const end = html.search(/<\/head>/i);
  const head = end >= 0 ? html.slice(0, end) : html.slice(0, 200_000);
  const meta: Record<string, string> = {};
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property || a.name || '').toLowerCase();
    if (key && a.content != null && !(key in meta)) meta[key] = decodeEntities(a.content).trim();
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];
  const abs = (u: string | undefined) => {
    if (!u) return null;
    try {
      const r = new URL(decodeEntities(u.trim()), base);
      return r.protocol === 'http:' || r.protocol === 'https:' ? r.href : null;
    } catch {
      return null;
    }
  };

  const icons: { href: string; score: number }[] = [];
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel || '').toLowerCase();
    if (!/\bicon\b|apple-touch-icon/.test(rel) || /mask-icon/.test(rel)) continue;
    const href = abs(a.href);
    if (!href) continue;
    const size = Number(/(\d+)x\d+/.exec(a.sizes || '')?.[1] || 0);
    // Prefer ~32–64px raster or SVG; huge touch icons are fine but last.
    const score =
      /\.svg(\?|$)/i.test(href) || a.type === 'image/svg+xml'
        ? 90
        : size
          ? 100 - Math.abs(size - 48) / 4
          : rel.includes('apple')
            ? 60
            : 50;
    icons.push({ href, score });
  }
  icons.sort((a, b) => b.score - a.score);
  const fallbackIcon = abs('/favicon.ico');
  return {
    title:
      meta['og:title'] ||
      meta['twitter:title'] ||
      decodeEntities(titleTag ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
    description: meta['og:description'] || meta['twitter:description'] || meta.description || '',
    siteName: meta['og:site_name'] || meta['application-name'] || '',
    image: abs(meta['og:image'] || meta['og:image:url'] || meta['twitter:image'] || meta['twitter:image:src']),
    icons: [...icons.map((i) => i.href), ...(fallbackIcon ? [fallbackIcon] : [])],
  };
}

async function toDataUrl(url: string, max: number): Promise<string | null> {
  try {
    const res = await get(url, 'image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8', 6000);
    if (!res.ok) return null;
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const guessed = type.startsWith('image/') ? type : /\.ico(\?|$)/i.test(url) ? 'image/x-icon' : '';
    if (!guessed) return null;
    const bytes = await readCapped(res, max);
    if (!bytes || bytes.length < 16) return null;
    return `data:${guessed};base64,${Buffer.from(bytes).toString('base64')}`;
  } catch {
    return null;
  }
}

async function fetchPreview(url: string): Promise<LinkPreview | null> {
  const res = await get(url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5');
  const finalUrl = res.url || url;
  const host = new URL(finalUrl).hostname.replace(/^www\./, '');
  let head: ParsedHead = {
    title: '',
    description: '',
    siteName: '',
    image: null,
    icons: [new URL('/favicon.ico', finalUrl).href],
  };
  if (res.ok && /html/i.test(res.headers.get('content-type') || '')) {
    const bytes = await readCapped(res, MAX_HTML);
    if (bytes) {
      const ctype = res.headers.get('content-type') || '';
      let charset = /charset=([\w-]+)/i.exec(ctype)?.[1];
      const ascii = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
      charset ||= /<meta[^>]+charset=["']?([\w-]+)/i.exec(ascii)?.[1];
      let html: string;
      try {
        html = new TextDecoder(charset || 'utf-8').decode(bytes);
      } catch {
        html = new TextDecoder('utf-8').decode(bytes);
      }
      head = parseHead(html, finalUrl);
    }
  } else {
    await res.body?.cancel().catch(() => {});
  }

  const [icon, image] = await Promise.all([
    (async () => {
      for (const candidate of head.icons.slice(0, 3)) {
        const data = await toDataUrl(candidate, MAX_ICON);
        if (data) return data;
      }
      return null;
    })(),
    head.image ? toDataUrl(head.image, MAX_IMAGE) : Promise.resolve(null),
  ]);

  if (!head.title && !icon && !image) return null;
  return {
    url: finalUrl,
    title: head.title.slice(0, 200),
    description: head.description.slice(0, 300),
    siteName: head.siteName || host,
    icon,
    image,
  };
}

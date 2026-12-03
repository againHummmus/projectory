import { useEffect, useState } from 'react';
import type { LinkPreview } from '../../../shared/types';
import { api } from '../lib/bridge';

// Session cache: the card re-renders often, the preview is fetched once per URL.
const previews = new Map<string, Promise<LinkPreview | null>>();

export function useLinkPreview(url: string | null | undefined): LinkPreview | null | undefined {
  // Remembers which URL the preview belongs to: for a new URL it is "loading" at once, without an extra render.
  const [loaded, setLoaded] = useState<{ url: string; preview: LinkPreview | null } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    let job = previews.get(url);
    if (!job) {
      job = api.getLinkPreview(url).catch(() => null);
      previews.set(url, job);
    }
    void job.then((preview) => alive && setLoaded({ url, preview }));
    return () => {
      alive = false;
    };
  }, [url]);
  if (!url) return null;
  return loaded?.url === url ? loaded.preview : undefined;
}

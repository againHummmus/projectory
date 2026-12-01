import { useEffect, useState } from 'react';
import type { LinkPreview } from '../../../shared/types';
import { api } from '../lib/bridge';

// Session cache: the card re-renders often, the preview is fetched once per URL.
const previews = new Map<string, Promise<LinkPreview | null>>();

export function useLinkPreview(url: string | null | undefined): LinkPreview | null | undefined {
  const [value, setValue] = useState<LinkPreview | null | undefined>(undefined);
  useEffect(() => {
    if (!url) {
      setValue(null);
      return;
    }
    let alive = true;
    setValue(undefined);
    let job = previews.get(url);
    if (!job) {
      job = api.getLinkPreview(url).catch(() => null);
      previews.set(url, job);
    }
    void job.then((v) => alive && setValue(v));
    return () => {
      alive = false;
    };
  }, [url]);
  return value;
}


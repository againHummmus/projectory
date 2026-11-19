import { Globe } from 'lucide-react';
import { useEffect, useState } from 'react';
import { hostOf } from '../../../shared/text';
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

/** Site icon from the preview, or a neutral globe while loading / when the site has none. */
export function Favicon({ preview, size = 20 }: { preview: LinkPreview | null | undefined; size?: number }) {
  const [broken, setBroken] = useState(false);
  const src = preview?.icon;
  return (
    <span className={`favicon ${preview === undefined ? 'favicon--loading' : ''}`} style={{ width: size, height: size }}>
      {src && !broken ? <img src={src} alt="" width={size} height={size} onError={() => setBroken(true)} /> : <Globe size={Math.round(size * 0.7)} />}
    </span>
  );
}

/** Large preview of the production site: OG image, title, description, host. */
export function LinkCard({ url, onOpen, actions }: { url: string; onOpen: () => void; actions?: React.ReactNode }) {
  const preview = useLinkPreview(url);
  const host = hostOf(url) ?? url;
  return (
    <div className={`link-card ${preview?.image ? '' : 'link-card--compact'}`}>
      <button className="link-card__body" onClick={onOpen} title={url}>
        {preview?.image ? (
          <img className="link-card__image" src={preview.image} alt="" />
        ) : (
          <span className="link-card__tile">
            <Favicon preview={preview} size={24} />
          </span>
        )}
        <span className="link-card__text">
          <span className="link-card__site">
            <Favicon preview={preview} size={14} />
            {host}
          </span>
          <span className="link-card__title">{preview === undefined ? <span className="skeleton skeleton--title" /> : preview?.title || host}</span>
          {preview === undefined ? (
            <span className="skeleton skeleton--line" />
          ) : (
            preview?.description && <span className="link-card__desc">{preview.description}</span>
          )}
        </span>
      </button>
      {actions && <div className="link-card__actions">{actions}</div>}
    </div>
  );
}

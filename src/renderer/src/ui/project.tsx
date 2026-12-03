// Pieces that show a project: icon, tiles, status pill and the "Open in…" button.
import { useEffect, useState } from 'react';
import type { Tone } from '../../../shared/technologies';
import { normalizeUrl, serviceNameFromUrl } from '../../../shared/text';
import { type ProjectStatus, type ProjectSummary, type ProjectTool, type Service } from '../../../shared/types';
import { api, errorMessage } from '../lib/bridge';
import { useLatest } from '../lib/hooks';
import { relativeTime } from '../lib/format';
import { BrandLogo, findBrand, type Brand } from './brands';
import { BracketsIcon } from './graphics';
import { useLinkPreview } from './link';
import { Menu, useToast, type MenuItem } from './overlay';

export const STATUS_TONE: Record<ProjectStatus, Tone> = {
  active: 'green',
  idea: 'pink',
  paused: 'orange',
  shipped: 'blue',
  abandoned: 'gray',
};

const LETTER_TONES: Tone[] = ['green', 'pink', 'orange', 'blue'];

// ---------- Images loaded through main ----------

// Session cache: icons are read once, while the list and the cards re-render often.
const images = new Map<string, { job: Promise<void>; value?: string | null }>();

/** undefined while loading, null when there is no image. Nothing is loaded without a key. */
function useImage(key: string | null, load: () => Promise<string | null>): string | null | undefined {
  const [, refresh] = useState(0);
  const loadRef = useLatest(load);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    let entry = images.get(key);
    if (!entry) {
      const created: { job: Promise<void>; value?: string | null } = { job: Promise.resolve() };
      created.job = loadRef.current().then(
        (v) => void (created.value = v),
        () => void (created.value = null),
      );
      images.set(key, created);
      entry = created;
    }
    if (entry.value === undefined) void entry.job.then(() => alive && refresh((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [key, loadRef]);
  return key ? images.get(key)?.value : null;
}

// ---------- Project icon ----------

/**
 * Room for the picture in px: the size of .project-icon--* minus the padding and border. Rows only have 36,
 * but use the same limit as cards, so a project looks the same in both views.
 */
const ICON_ROOM = { sm: 52, md: 52, lg: 118 };

/** The icon found in the project folder on a white plate, or the first letter of the name. */
export function ProjectIcon({
  project: p,
  size = 'md',
}: {
  project: Pick<ProjectSummary, 'id' | 'path' | 'folderState' | 'name'>;
  size?: 'sm' | 'md' | 'lg';
}) {
  // A smaller picture would have to be enlarged.
  const minSize = Math.ceil(ICON_ROOM[size] * window.devicePixelRatio);
  const icon = useImage(p.folderState === 'ok' ? `project:${p.id}:${p.path}:${minSize}` : null, () =>
    api.getProjectIcon(p.id, minSize),
  );
  const [broken, setBroken] = useState<string | null>(null);
  const letter = [...p.name.trim()][0]?.toUpperCase() ?? '?';
  if (icon && icon !== broken) {
    return (
      <span className={`project-icon project-icon--${size}`}>
        <img src={icon} alt="" draggable={false} onError={() => setBroken(icon)} />
      </span>
    );
  }
  const empty = p.folderState === 'none';
  const tone = LETTER_TONES[letter.charCodeAt(0) % LETTER_TONES.length];
  return (
    <span
      className={`project-icon project-icon--${size} project-icon--letter ${empty ? 'project-icon--empty' : ''} tone--${tone}`}
      aria-hidden
    >
      {letter}
      {size === 'lg' && !empty && '.'}
    </span>
  );
}

// ---------- Logos of tools and services ----------

/** "VS Code" -> "VS", "Unity" -> "U" */
function monogram(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return first.length > 0 && first.length <= 2 ? first : ([...first][0]?.toUpperCase() ?? '?');
}

/**
 * The first one that exists: the program's own icon, the brand logo, the site icon, the first letter.
 * `program` is undefined while it loads: the tile stays empty instead of flashing another logo.
 */
function Logo({
  name,
  program,
  brand,
  site,
  size,
}: {
  name: string;
  program?: string | null;
  brand: Brand | null;
  site?: string | null;
  size: number;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  if (program === undefined) return null;
  const image = (src: string) => (
    <img src={src} alt="" width={size} height={size} draggable={false} onError={() => setBroken(src)} />
  );
  if (program && program !== broken) return image(program);
  if (brand) return <BrandLogo brand={brand} size={Math.round(size * 0.85)} />;
  if (site && site !== broken) return image(site);
  return <span className="tile__letter">{monogram(name)}</span>;
}

/** Programs keep their own colors, so their tile is neutral. */
export function ToolTile({ projectId, tool, tone }: { projectId: string; tool: ProjectTool; tone: Tone }) {
  const key = `tool:${tool.type}:${tool.name}:${tool.target}`;
  const program = useImage(tool.type === 'server' ? null : key, () => api.getToolIcon(projectId, tool.id));
  const brand = findBrand(tool.name);
  return (
    <span className={`tile tone--${tone} ${program ? 'tile--image' : ''}`} aria-hidden>
      <Logo name={tool.name} program={program} brand={brand} size={26} />
    </span>
  );
}

export function ServiceTile({ service, tone }: { service: Service; tone: Tone }) {
  const preview = useLinkPreview(normalizeUrl(service.url));
  // The link is more reliable than the name: "Design" that leads to figma.com is Figma.
  const brand = findBrand(serviceNameFromUrl(service.url)) ?? findBrand(service.name);
  const site = preview?.icon ?? null;
  return (
    <span className={`tile tone--${tone} ${!brand && site ? 'tile--image' : ''}`} aria-hidden>
      <Logo name={service.name} program={null} brand={brand} site={site} size={22} />
    </span>
  );
}

// ---------- Last activity ----------

export function lastActivityOf(p: ProjectSummary): string | null {
  return p.activity?.lastActivity ?? (p.folderState === 'ok' ? null : p.updatedAt);
}

export function LastActivity({ project: p }: { project: ProjectSummary }) {
  const last = lastActivityOf(p);
  return <span title={last ? new Date(last).toLocaleString('en') : undefined}>{last ? relativeTime(last) : '…'}</span>;
}

// ---------- Open in… ----------

/** Lists the installed apps in a menu. Ctrl+O still opens the default editor without asking. */
export function OpenInButton({ project: p, variant }: { project: ProjectSummary; variant: 'solid' | 'soft' }) {
  const [items, setItems] = useState<MenuItem[]>([]);
  const { show } = useToast();

  const load = async () => {
    try {
      const targets = await api.getOpenTargets(p.id);
      setItems(
        targets.map((t) => ({
          label: t.label,
          icon: (
            <span className="app-mark">
              <Logo name={t.label} program={t.icon ?? null} brand={findBrand(t.label)} size={18} />
            </span>
          ),
          onSelect: () =>
            void api.openProject(p.id, t.id).then(
              (res) => !res.ok && show(res.error, 'danger'),
              (err) => show(errorMessage(err), 'danger'),
            ),
        })),
      );
    } catch (err) {
      show(errorMessage(err), 'danger');
    }
  };

  if (p.folderState !== 'ok') return null;
  return (
    // The menu is a portal, but React events still bubble to the card, which would open the project.
    <span className="open-in-wrap" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <Menu
        items={items}
        className="menu--bubble"
        placement="top"
        align="center"
        onOpen={load}
        trigger={(t) => (
          <button
            type="button"
            className={`open-in open-in--${variant}`}
            aria-label={`Open ${p.name} in an app`}
            {...t}
          >
            <span className="open-in__icon">
              <BracketsIcon size={variant === 'solid' ? 24 : 16} />
            </span>
            Open in...
          </button>
        )}
      />
    </span>
  );
}

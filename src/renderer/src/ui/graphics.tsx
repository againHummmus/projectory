// Custom shapes from the design: folder, note tab, wave, mascot and the few icons Lucide does not have.
import type { CSSProperties } from 'react';

// ---------- Folder ----------

export const FOLDER_HEIGHT = 221;

/** Outline of a folder of any width. The tab on the left keeps its size. */
export function folderPath(w: number, h = FOLDER_HEIGHT): string {
  return [
    'M0.5 10.5a10 10 0 0 1 10-10H127',
    'C137.5 0.5 147 6.5 151.5 16',
    'C156 25.5 165.5 31.5 176 31.5',
    `H${w - 10.5}a10 10 0 0 1 10 10`,
    `V${h - 10.5}a10 10 0 0 1-10 10`,
    'H10.5a10 10 0 0 1-10-10Z',
  ].join('');
}

// ---------- Note tab ----------

const TAB_HEIGHT = 30;
/** Width of a slanted side. Neighbors share it: their sides cross there. */
const TAB_SIDE = 28;
const TAB_BODY = 160;

/** The first tab starts at the card's left edge, so its left side is straight. */
export function noteTab(index: number) {
  const first = index === 0;
  const left = first ? 0 : TAB_SIDE;
  const right = left + TAB_BODY;
  const width = right + TAB_SIDE;
  const start = first
    ? 'M0.5 29.5V12.5a12 12 0 0 1 12-12'
    : 'M0 29.5C6 29.5 8.5 27.6 10.5 23L17.5 7C19.5 2.4 22 0.5 28 0.5';
  return {
    x: first ? 0 : index * (TAB_BODY + TAB_SIDE) - TAB_SIDE,
    width,
    /** Centers the title at half the height, where a slanted side has taken half of its width. */
    padding: `0 ${TAB_SIDE}px 0 ${first ? TAB_SIDE / 2 : TAB_SIDE}px`,
    /** Outline, also used as the click area. */
    curve: `${start}H${right}c6 0 8.5 1.9 10.5 6.5l7 16c2 4.6 4.5 6.5 10.5 6.5`,
  };
}

/** Width of a row of tabs. */
export const noteTabsWidth = (count: number) => count * (TAB_BODY + TAB_SIDE);

export function NoteTabShape({ index }: { index: number }) {
  const { curve, width } = noteTab(index);
  return (
    <svg className="note-tab__shape" width={width} height={TAB_HEIGHT} aria-hidden>
      <path className="note-tab__fill" d={`${curve}V30H${index === 0 ? 0.5 : 0}Z`} />
      {/* The card's top border, which this tab covers. The active tab hides it and opens into the card. */}
      <path className="note-tab__base" d={`M0 29.5H${width}`} />
      <path className="note-tab__line" d={curve} />
    </svg>
  );
}

// ---------- Wave under the project header ----------

export function WaveDivider() {
  const wave = 'M0 9.5C6.9 2.11 13.79 2.11 20.69 9.5S34.48 16.89 41.38 9.5';
  return (
    <svg className="wave" width="100%" height="19" aria-hidden>
      <defs>
        <pattern id="wave" width="41.38" height="19" patternUnits="userSpaceOnUse">
          <path className="wave__fill" d={`${wave}V0H0Z`} />
          <path className="wave__line" d={wave} />
        </pattern>
      </defs>
      <rect width="100%" height="19" fill="url(#wave)" />
    </svg>
  );
}

// ---------- Mascot ----------

const FOLDER_BODY =
  'M21.5 10.2c0-5.5 4.5-10 10-10h67.8c6.4 0 12.3 3.7 15.1 9.6 2.8 5.8 8.6 9.6 15.1 9.6h98.5c5.5 0 10 4.5 10 10v97c0 5.5-4.5 10-10 10H31.5c-5.5 0-10-4.5-10-10Z';

const MOUTHS = {
  neutral: 'M114.7 84.2h34.8',
  meh: 'M109.9 84.4c13.6-5.1 28.3-6.6 42.7-4.3l1.1.2',
  sad: 'M114.3 84.3l1-.8c10-8 24.2-7.7 33.8.8',
};

function Face({ mood }: { mood: keyof typeof MOUTHS }) {
  return (
    <>
      <path d={FOLDER_BODY} />
      <circle className="mascot__eye" cx="112.3" cy="59.1" r="3.1" />
      <circle className="mascot__eye" cx="151.8" cy="59.1" r="3.1" />
      <path d={MOUTHS[mood]} />
    </>
  );
}

/** The folder that shrugs on empty screens. */
export function Mascot({ mood }: { mood: 'meh' | 'sad' }) {
  return (
    <svg className="mascot" width="327" height="140" viewBox="-34 -2 327 140" aria-hidden>
      <Face mood={mood} />
      <path d="M-26.2 65.6l9.1-2.6M-30 62.4l9.1-2.6M-22.4 68.9l9.1-2.7c1.9-.6 3.9.3 4.7 2L-1.4 82.5c1.1 2.2 4 2.9 6 1.4l14.4-11" />
      <path d="M285.3 64.6l-9.1-2.6M290.3 61.6l-9.2-2.6M281.6 68l-9.1-2.7c-1.9-.6-3.9.3-4.7 2l-7.2 14.3c-1.1 2.2-4 2.9-6 1.4l-14.4-11" />
    </svg>
  );
}

/** Each limb in the four dance poses: arm, forearm and fingers on both sides, then legs. Feet stay on the ground. */
const LIMBS: [string, string, string, string][] = [
  ['M10.8 48.3L19.3 72.7', 'M-0.6 41.1L19.4 63.5', 'M-2.1 57.5L19.4 72.7', 'M-0.6 41.1L19.4 63.5'],
  ['M2.6 27.8L10.8 48.3', 'M-11.5 19.5L-0.6 41.1', 'M-13 37L-2.1 57.5', 'M-11.5 19.5L-0.6 41.1'],
  ['M2.6 27.8L14.5 22.2', 'M-11.5 19.5L-18 6.3', 'M-13 37L-27.5 38', 'M-11.5 19.5L-18 6.3'],
  ['M5 21.9L13.6 17.9', 'M-10.4 12L-14.5 3.5', 'M-19.3 33.1L-28.8 33.8', 'M-10.4 12L-14.5 3.5'],
  ['M3.1 17.8L11.7 13.8', 'M-6.3 10L-10.5 1.5', 'M-19.6 28.6L-29.1 29.3', 'M-6.3 10L-10.5 1.5'],
  ['M240.7 71.8L262 58.5', 'M240.7 62.6L251.2 37.4', 'M240.6 71.8L243.5 47.7', 'M240.7 62.6L251.2 37.4'],
  ['M262 58.5L272.5 39', 'M251.2 37.4L262 15.8', 'M243.5 47.7L253 26.5', 'M251.2 37.4L262 15.8'],
  ['M272.5 39L285 41.2', 'M262 15.8L268 4.3', 'M253 26.5L244.5 15.3', 'M262 15.8L268 4.3'],
  ['M277.4 35.5L286.8 37.1', 'M260.3 9.8L264.7 1.4', 'M253.1 19.5L247.4 11.9', 'M260.3 9.8L264.7 1.4'],
  ['M278.2 31L287.6 32.7', 'M256.3 7.7L260.7 -0.7', 'M256.7 16.7L251 9.2', 'M256.3 7.7L260.7 -0.7'],
  ['M64 165.7L76 136.2', 'M75 161.5L75 126', 'M88 162.4L76 136.2', 'M75 161.5L75 126'],
  ['M64 165.7L75 193.2', 'M75 161.5L75 193.2', 'M88 162.4L70.5 192.5', 'M75 161.5L75 193.2'],
  ['M162.7 165.7L177 136.2', 'M176 159.5L176 125.5', 'M188 163L177 136.2', 'M176 159.5L176 125.5'],
  ['M162.7 165.7L176 193.2', 'M176 159.5L176 193.2', 'M188 163L171 193', 'M176 159.5L176 193.2'],
];

/** The dancing folder. Poses are blended with CSS (see .mascot__limb), as in the Figma prototype. */
export function DancingMascot({ size = 200 }: { size?: number }) {
  return (
    <svg className="mascot mascot--dancing" width={size} height={size * 0.63} viewBox="-31 -10 322 208" aria-hidden>
      <g className="mascot__body">
        <Face mood="neutral" />
      </g>
      {LIMBS.map((poses, i) => (
        <path
          key={i}
          className="mascot__limb"
          d={poses[0]}
          style={Object.fromEntries(poses.map((d, p) => [`--pose-${p + 1}`, `path('${d}')`])) as CSSProperties}
        />
      ))}
      <path d="M67 193.2h10M168 193.2h10" />
    </svg>
  );
}

// ---------- Icons ----------

export function BracketsIcon({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M15.7 18.33c1.48 0 2.68-.77 2.68-1.71 0-1.83.02-2.59 1.73-3.68.52-.34.52-.88 0-1.21-1.71-1.1-1.73-1.85-1.73-3.68 0-.95-1.2-1.72-2.68-1.72M9.3 18.33c-1.48 0-2.68-.77-2.68-1.71 0-1.83-.02-2.59-1.73-3.68-.52-.34-.52-.88 0-1.21 1.71-1.1 1.73-1.85 1.73-3.68 0-.95 1.2-1.72 2.68-1.72" />
    </svg>
  );
}

export function GridViewIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      {[1, 10.33].map((x) =>
        [1, 10.33].map((y) => <rect key={`${x}-${y}`} x={x} y={y} width="6.67" height="6.67" rx="2" />),
      )}
    </svg>
  );
}

export function ListViewIcon() {
  return (
    <svg width="19" height="19" viewBox="0 0 19 19" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      {[1, 7.8, 14.6].map((y) => (
        <rect key={y} x="1" y={y} width="17" height="3.4" rx="1" />
      ))}
    </svg>
  );
}

export function FilterIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden>
      <rect x="0.5" y="2.5" width="13" height="1.5" rx="0.75" />
      <rect x="3" y="6.25" width="8" height="1.5" rx="0.75" />
      <rect x="5.5" y="10" width="3" height="1.5" rx="0.75" />
    </svg>
  );
}

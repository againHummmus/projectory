// The whole video is one pure function of time: render(t) sets every style for that instant, so a frame-by-frame
// render (render.mts) is deterministic. Open the page with ?t=12.5 to look at one moment, or ?play to watch it.

// Where things are on the real screens, measured by capture.mts. Loaded at run time, like the screenshots next to it:
// .promo/ is not in git, so a static import would break the typecheck on a fresh clone and in CI.
type Box = { x: number; y: number; width: number; height: number };
type Shot<K extends string> = { width: number; height: number } & Partial<Record<K, Box | null>>;
interface Layout {
  'list-light': Shot<'card' | 'icon'>;
  'card-light': Shot<'icon' | 'title' | 'links' | 'services' | 'tools' | 'notes' | 'claude'>;
}
const response = await fetch('/.promo/shots/layout.json');
if (!response.ok) throw new Error('No .promo/shots/layout.json: run node scripts/promo/capture.mts first.');
const layout = (await response.json()) as Layout;

export const DURATION = 28;
const W = 1080;
const CY = 1060; // where the camera centers the world on the screen; the headline lives above

// ---------- math ----------
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const prog = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const io = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const out = (x: number) => 1 - (1 - x) ** 3;
const out5 = (x: number) => 1 - (1 - x) ** 5;
const sine = (x: number) => -(Math.cos(Math.PI * x) - 1) / 2;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as unknown as T;

// ---------- camera ----------
interface Cam {
  cx: number;
  cy: number;
  s: number;
  r?: number;
}
type Key = Cam & { t: number; ease?: (x: number) => number };

/** Zooms keep the moving point straight on screen: the center follows 1/scale, the scale is geometric. */
function camAt(keys: Key[], t: number): Required<Cam> {
  if (t <= keys[0].t) return { r: 0, ...keys[0] };
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    if (t > b.t) continue;
    const k = (b.ease ?? io)(prog(t, a.t, b.t));
    const s = Math.exp(lerp(Math.log(a.s), Math.log(b.s), k));
    const w = Math.abs(a.s - b.s) < 1e-6 ? k : (1 / s - 1 / a.s) / (1 / b.s - 1 / a.s);
    return { cx: lerp(a.cx, b.cx, w), cy: lerp(a.cy, b.cy, w), s, r: lerp(a.r ?? 0, b.r ?? 0, k) };
  }
  return { r: 0, ...keys[keys.length - 1] };
}

/** Puts world point (ax, ay) at screen point (px, py), scaled and turned around that point. */
function place(
  world: HTMLElement,
  dots: HTMLElement,
  ax: number,
  ay: number,
  px: number,
  py: number,
  s: number,
  r = 0,
) {
  world.style.transform = `translate(${px}px,${py}px) rotate(${r}deg) scale(${s}) translate(${-ax}px,${-ay}px)`;
  // The app's dotted canvas (18 px grid, screens.css), anchored to the world so it zooms with it.
  dots.style.backgroundImage = `radial-gradient(circle, var(--canvas-dot) ${0.75 * s}px, transparent ${s}px)`;
  dots.style.backgroundSize = `${18 * s}px ${18 * s}px`;
  dots.style.backgroundPosition = `${px - ax * s}px ${py - ay * s}px`;
}
const center = (world: HTMLElement, dots: HTMLElement, c: Required<Cam>) =>
  place(world, dots, c.cx, c.cy, W / 2, CY, c.s, c.r);

const toScreen = (c: Required<Cam>, x: number, y: number) => ({
  x: W / 2 + (x - c.cx) * c.s,
  y: CY + (y - c.cy) * c.s,
});

// ---------- geometry from the real screens ----------
const L = layout['list-light'];
const C = layout['card-light'];
const card = L.card!;
const cardMid = { x: card.x + card.width / 2, y: card.y + card.height / 2 };
const listIcon = { x: L.icon!.x + L.icon!.width / 2, y: L.icon!.y + L.icon!.height / 2 };
const cardIcon = { x: C.icon!.x + C.icon!.width / 2, y: C.icon!.y + C.icon!.height / 2 };
const ICON_RATIO = 52 / 118; // the orange tile on a folder card vs. on the project screen
const toggle = { x: C.claude!.x + C.claude!.width / 2, y: C.claude!.y + C.claude!.height / 2 };
// Where the camera stops on the project screen, from the boxes capture.mts measured (layout.json).
const mid = (b: Box) => ({
  x: b.x + b.width / 2,
  y: b.y + b.height / 2,
});
const head = { x: (C.icon!.x + C.links!.x + C.links!.width) / 2, y: C.icon!.y + C.icon!.height / 2 };
const toolsAt = mid(C.tools!);
const servicesAt = mid(C.services!);
const notesAt = { x: C.notes!.x + C.notes!.width / 2, y: C.notes!.y + 130 };

/** Folder outline of the app (ui/graphics.tsx). */
const folderPath = (w: number, h: number) =>
  [
    'M0.5 10.5a10 10 0 0 1 10-10H127',
    'C137.5 0.5 147 6.5 151.5 16',
    'C156 25.5 165.5 31.5 176 31.5',
    `H${w - 10.5}a10 10 0 0 1 10 10`,
    `V${h - 10.5}a10 10 0 0 1-10 10`,
    'H10.5a10 10 0 0 1-10-10Z',
  ].join('');

/** A sheet of the logo: a folder with its tab on the left. */
function leaf(x: number, y: number, w: number, h: number) {
  const r = 24;
  const tab = w * 0.4;
  const th = 38;
  return [
    `M${x} ${y + r}a${r} ${r} 0 0 1 ${r}-${r}`,
    `H${x + tab - 22}`,
    `C${x + tab - 2} ${y} ${x + tab + 4} ${y + th} ${x + tab + 34} ${y + th}`,
    `H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}`,
    `V${y + h - r}a${r} ${r} 0 0 1-${r} ${r}`,
    `H${x + r}a${r} ${r} 0 0 1-${r}-${r}Z`,
  ].join('');
}

// ---------- timeline ----------
const LIST_CAM: Key[] = [
  { t: 0, cx: cardMid.x, cy: cardMid.y, s: 2.02 },
  { t: 4.6, cx: cardMid.x, cy: cardMid.y, s: 2.2, ease: sine },
  { t: 8.4, cx: cardMid.x, cy: cardMid.y + 4, s: 2.0, ease: sine },
  { t: 11.1, cx: 640, cy: 650, s: 0.78 },
  { t: 12.2, cx: 640, cy: 650, s: 0.8, ease: sine },
  { t: 13.4, cx: listIcon.x, cy: listIcon.y, s: 3.4 },
];
const MATCH = { from: 12.95, to: 13.4 }; // list -> project screen, locked on the icon
const CARD_CAM: Key[] = [
  { t: MATCH.to, cx: cardIcon.x, cy: cardIcon.y, s: 3.4 * ICON_RATIO, r: 6.6 },
  { t: 14.4, cx: head.x, cy: head.y, s: 1.6 },
  { t: 15.3, cx: head.x + 4, cy: head.y + 2, s: 1.63, ease: sine },
  { t: 16.0, cx: toolsAt.x, cy: toolsAt.y, s: 1.6 },
  { t: 16.6, cx: toolsAt.x + 4, cy: toolsAt.y + 2, s: 1.62, ease: sine },
  { t: 17.2, cx: servicesAt.x, cy: servicesAt.y, s: 1.6 },
  { t: 17.6, cx: servicesAt.x + 4, cy: servicesAt.y + 2, s: 1.62, ease: sine },
  { t: 18.3, cx: notesAt.x, cy: notesAt.y, s: 1.4 },
  { t: 19.1, cx: toggle.x, cy: toggle.y, s: 2.6 },
];
const NIGHT = { from: 18.75, to: 19.75 };

interface Headline {
  text: string;
  in: number;
  out: number;
  top?: number;
  sub?: boolean;
  dark?: boolean;
  /** Seconds between words; the default 0.07 is for six words. */
  stagger?: number;
}
const HEADLINES: Headline[] = [
  { text: 'Links here, notes there,\npaths somewhere else.', in: -0.4, out: 4.35 },
  { text: 'Projectory keeps them\nin one folder.', in: 4.9, out: 8.3 },
  { text: 'Every project.\nOne calm window.', in: 8.9, out: 12.3 },
  { text: 'Open one.\nIt’s all there.', in: 13.7, out: 18.45 },
  { text: 'Claude reads it too.', in: 19.6, out: 23.95, top: 330, dark: true },
  // Nine words revealed over the same 0.35 s as the six of the first cut, so the line lands with the soundtrack.
  {
    text: 'Through a local MCP server.\nIt writes only when asked.',
    in: 20.05,
    out: 23.95,
    top: 440,
    sub: true,
    dark: true,
    stagger: 0.35 / 8,
  },
];

const CAPTIONS: [string, number, number][] = [
  ['Links', 14.25, 15.45],
  ['Tools', 15.6, 16.65],
  ['Services', 16.8, 17.7],
  ['Notes', 17.85, 19.2],
];

type Icon = 'folder' | 'branch' | 'terminal' | 'bolt';
interface Bit {
  text: string;
  sx: number; // where it sits on screen at the start (camera scale 2.1)
  sy: number;
  rot: number;
  dot?: string;
  icon?: Icon;
  mono?: boolean;
  note?: string;
}
// Everything here is Glisk's, from the gallery's sample project.
const BITS: Bit[] = [
  { text: 'glisk.app', dot: 'var(--green)', sx: 300, sy: 610, rot: -4 },
  { text: '~\\Projects\\Personal\\glisk', icon: 'folder', sx: 690, sy: 700, rot: 3 },
  { text: 'feat/widget', icon: 'branch', sx: 250, sy: 830, rot: 5 },
  { text: 'localhost:8081', icon: 'terminal', sx: 805, sy: 915, rot: -3 },
  { text: 'Release checklist', note: 'Bump the build number, then eas submit.', sx: 300, sy: 1095, rot: -6 },
  { text: 'supabase.com/…/abcd1234', icon: 'bolt', sx: 715, sy: 1160, rot: 2 },
  { text: 'staging.glisk.app', dot: 'var(--orange)', sx: 290, sy: 1340, rot: 4 },
  { text: 'figma.com/design/…/Glisk', dot: 'var(--pink)', sx: 720, sy: 1430, rot: -5 },
  { text: 'linear.app/glisk', dot: '#5e6ad2', sx: 350, sy: 1575, rot: -2 },
  { text: 'eas submit --platform ios', mono: true, sx: 735, sy: 1690, rot: 3 },
];
const ICONS: Record<Icon, string> = {
  folder:
    '<path d="M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.5 1.5h5A1.5 1.5 0 0 1 14 6v5.5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5z"/>',
  branch:
    '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5" r="1.5"/><path d="M4.5 5v6M11.5 6.5c0 3-7 2-7 4.5"/>',
  terminal: '<path d="M3 4.5l3.5 3.5L3 11.5M8.5 12h5"/>',
  bolt: '<path d="M9 1.5L3 9h4.5L7 14.5 13 7H8.5z" fill="#3ecf8e" stroke="none"/>',
};

const ANSWER: [string, ('b' | 'a' | 'br')?][] = [
  ['It’s '],
  ['abcd1234', 'b'],
  [':'],
  ['', 'br'],
  ['supabase.com/dashboard/project/abcd1234', 'a'],
  ['', 'br'],
  ['Your note on it says “Database and auth.”'],
];

// ---------- DOM ----------
interface Built {
  bits: { el: HTMLElement; w: number; h: number; x: number; y: number; tx: number; ty: number; rot: number }[];
  heads: { el: HTMLElement; words: HTMLElement[]; h: Headline }[];
  caps: HTMLElement[];
  answer: HTMLElement[];
  folderLen: number;
}
let built: Built;

function words(text: string, into: HTMLElement): HTMLElement[] {
  const all: HTMLElement[] = [];
  text.split('\n').forEach((line, i) => {
    if (i) into.appendChild(document.createElement('br'));
    line.split(' ').forEach((word, j, arr) => {
      const w = document.createElement('span');
      w.className = 'w';
      w.textContent = word + (j < arr.length - 1 ? ' ' : '');
      into.appendChild(w);
      all.push(w);
    });
  });
  return all;
}

function build(): Built {
  // Glisk's folder: outline + its real pixels clipped to the folder shape.
  const d = folderPath(card.width, card.height);
  const folder = $<SVGSVGElement>('#folder');
  folder.style.left = `${card.x}px`;
  folder.style.top = `${card.y}px`;
  const path = $<SVGPathElement>('#folder-path');
  path.setAttribute('d', d);
  const fill = $('#glisk-fill');
  Object.assign(fill.style, {
    left: `${card.x}px`,
    top: `${card.y}px`,
    width: `${card.width}px`,
    height: `${card.height}px`,
    backgroundPosition: `${-card.x}px ${-card.y}px`,
    clipPath: `path('${d}')`,
  });

  const ring = $('#toggle-ring');
  Object.assign(ring.style, {
    left: `${C.claude!.x - 10}px`,
    top: `${C.claude!.y - 7}px`,
    width: `${C.claude!.width + 20}px`,
    height: `${C.claude!.height + 14}px`,
  });

  const host = $('#bits');
  const bits = BITS.map((b, i) => {
    const el = document.createElement('div');
    el.className = `bit${b.mono ? ' bit--mono' : ''}${b.note ? ' bit--note' : ''}`;
    if (b.note) el.innerHTML = `<b></b><span></span>`;
    else if (b.dot) el.innerHTML = `<i class="dot" style="--tone:${b.dot}"></i><span></span>`;
    else if (b.icon) el.innerHTML = `<svg viewBox="0 0 16 16">${ICONS[b.icon]}</svg><span></span>`;
    else el.innerHTML = '<span></span>';
    if (b.note) {
      el.querySelector('b')!.textContent = b.text;
      el.querySelector('span')!.textContent = b.note;
    } else el.querySelector('span')!.textContent = b.text;
    host.appendChild(el);
    const s0 = 2.1;
    // Where it lands: spread a little inside the folder, below the tab.
    const tx = cardMid.x + ((i % 5) - 2) * 34;
    const ty = cardMid.y + 12 + (i % 2 ? 18 : -10);
    return {
      el,
      w: el.offsetWidth,
      h: el.offsetHeight,
      x: cardMid.x + (b.sx - W / 2) / s0,
      y: cardMid.y + (b.sy - CY) / s0,
      tx,
      ty,
      rot: b.rot,
    };
  });

  const heads = HEADLINES.map((h) => {
    const el = document.createElement('div');
    el.className = `headline${h.sub ? ' headline--sub' : ''}`;
    if (h.top) el.style.top = `${h.top}px`;
    if (h.dark && !h.sub) el.style.color = 'var(--d-text)';
    if (h.dark && h.sub) el.style.color = 'var(--d-text-3)';
    $('#headlines').appendChild(el);
    return { el, words: words(h.text, el), h };
  });

  const caps = CAPTIONS.map(([text]) => {
    const el = document.createElement('span');
    el.textContent = text;
    $('#captions').appendChild(el);
    return el;
  });

  const answerHost = $('#answer');
  const answer: HTMLElement[] = [];
  for (const [text, tag] of ANSWER) {
    if (tag === 'br') {
      answerHost.appendChild(document.createElement('br'));
      continue;
    }
    const parts = tag ? [text] : text.split(/(?<= )/);
    for (const part of parts) {
      const el = document.createElement(tag ?? 'span');
      el.className = 'w';
      el.textContent = part;
      answerHost.appendChild(el);
      answer.push(el);
    }
  }

  // Three whole folders sharing the bottom edge: the blue one covers the others at rest, and while they fly in
  // each reads as a folder rather than a strip.
  const bottom = 76 + 270;
  $('#leaf-pink').setAttribute('d', leaf(18, 0, 398, bottom));
  $('#leaf-orange').setAttribute('d', leaf(6, 34, 420, bottom - 34));
  $('#leaf-blue').setAttribute('d', leaf(0, 76, 432, 270));

  return { bits, heads, caps, answer, folderLen: path.getTotalLength() };
}

// ---------- render ----------
const DOT_OFF = [201, 197, 201];
const DOT_ON = [64, 59, 64];
const rgb = (a: number[], b: number[], k: number) => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], k))).join(',')})`;

function rise(el: HTMLElement, k: number, dy = 18, blur = 8) {
  el.style.opacity = String(k);
  el.style.transform = `translateY(${(1 - k) * dy}px)`;
  el.style.filter = k < 1 ? `blur(${(1 - k) * blur}px)` : '';
}

export function render(t: number) {
  const b = built;

  // ----- list layer: bits, folder, the list -----
  const lc = camAt(LIST_CAM, t);
  center($('#list'), $('#layer-list .dots'), lc);

  b.bits.forEach((bit, i) => {
    // The first frame is the thumbnail on social feeds: half of the bits are already there.
    const enter = out(prog(t, -0.6 + i * 0.14, -0.6 + i * 0.14 + 0.9));
    const fs = 4.95 + i * 0.17;
    const fly = io(prog(t, fs, fs + 1.15));
    const fx = bit.x + 4 * Math.sin(t * 0.6 + i * 1.7);
    const fy = bit.y + 5 * Math.sin(t * 0.5 + i * 2.3) + (1 - enter) * 12;
    // A gentle arc into the folder.
    const mx = (fx + bit.tx) / 2 + (bit.ty - fy) * 0.18 * (i % 2 ? 1 : -1);
    const my = (fy + bit.ty) / 2 - Math.abs(bit.tx - fx) * 0.18;
    const x = (1 - fly) ** 2 * fx + 2 * (1 - fly) * fly * mx + fly ** 2 * bit.tx;
    const y = (1 - fly) ** 2 * fy + 2 * (1 - fly) * fly * my + fly ** 2 * bit.ty;
    const rot = lerp(bit.rot + 1.2 * Math.sin(t * 0.7 + i), 0, fly);
    const scale = lerp(1, 0.32, fly ** 1.4) * lerp(0.96, 1, enter);
    const op = enter * (1 - prog(fly, 0.62, 0.95));
    bit.el.style.opacity = String(op);
    bit.el.style.visibility = op > 0.001 ? 'visible' : 'hidden';
    bit.el.style.transform = `translate(${x - bit.w / 2}px,${y - bit.h / 2}px) rotate(${rot}deg) scale(${scale})`;
    bit.el.style.filter = enter < 1 ? `blur(${(1 - enter) * 3}px)` : '';
  });

  const draw = io(prog(t, 4.45, 5.9));
  const path = $<SVGPathElement>('#folder-path');
  path.style.strokeDasharray = `${b.folderLen}`;
  path.style.strokeDashoffset = `${b.folderLen * (1 - draw)}`;
  path.style.opacity = String(draw > 0 ? 1 - prog(t, 7.9, 8.5) : 0);
  $('#glisk-fill').style.opacity = String(sine(prog(t, 6.95, 8.0)));
  const listShow = sine(prog(t, 8.5, 9.9));
  const win = $('#list-window');
  win.style.opacity = String(listShow);
  win.style.boxShadow = `0 30px 80px -10px rgba(38,31,38,${0.16 * listShow}), 0 2px 8px rgba(38,31,38,${0.05 * listShow})`;

  // ----- project screen, matched on the icon -----
  const cardLayer = $('#layer-card');
  const match = sine(prog(t, MATCH.from, MATCH.to));
  cardLayer.style.opacity = String(match);
  cardLayer.style.visibility = match > 0 ? 'visible' : 'hidden';
  if (t < MATCH.to) {
    const p = toScreen(lc, listIcon.x, listIcon.y);
    place($('#card'), $('#layer-card .dots'), cardIcon.x, cardIcon.y, p.x, p.y, lc.s * ICON_RATIO, 6.6);
  } else center($('#card'), $('#layer-card .dots'), camAt(CARD_CAM, t));
  $('#card-window').style.boxShadow = '0 30px 80px -10px rgba(38,31,38,0.16), 0 2px 8px rgba(38,31,38,0.05)';
  const ring = $('#toggle-ring');
  const rk = out(prog(t, 18.05, 18.5));
  ring.style.opacity = String(rk);
  ring.style.transform = `scale(${lerp(1.25, 1, rk)})`;

  const mist = sine(prog(t, 13.6, 14.3)) * (1 - prog(t, 18.6, 19.0));
  $('#mist-top').style.opacity = String(mist);
  $('#mist-bottom').style.opacity = String(mist);
  const capsOn = out(prog(t, 14.0, 14.6)) * (1 - prog(t, 18.55, 18.9));
  $('#captions').style.opacity = String(capsOn);
  $('#captions').style.transform = `translateY(${(1 - capsOn) * 14}px)`;
  b.caps.forEach((el, i) => {
    const [, a, z] = CAPTIONS[i];
    const k = sine(prog(t, a, a + 0.3)) * (1 - sine(prog(t, z - 0.3, z)));
    el.style.color = rgb(DOT_OFF, DOT_ON, k);
    el.style.setProperty('--on', String(k));
  });

  // ----- night: Claude -----
  const night = $('#night');
  const nk = io(prog(t, NIGHT.from, NIGHT.to));
  night.style.visibility = nk > 0 ? 'visible' : 'hidden';
  if (nk > 0) {
    const c = toScreen(camAt(CARD_CAM, t), toggle.x, toggle.y);
    night.style.clipPath = nk < 1 ? `circle(${nk * 2300}px at ${c.x}px ${c.y}px)` : '';
  }
  const chatOut = io(prog(t, 23.95, 24.45));
  const chat = $('#chat');
  chat.style.opacity = String(1 - chatOut);
  chat.style.transform = `translateY(${-chatOut * 24}px)`;
  rise($('.msg--user'), out5(prog(t, 20.4, 21.1)), 30, 0);
  rise($('.tool'), out5(prog(t, 21.1, 21.7)), 20, 0);
  const st = $('.tool__state');
  const done = out(prog(t, 21.95, 22.25));
  st.style.setProperty('--spin', `${t * 420}deg`);
  st.style.setProperty('--busy', String(1 - done));
  st.style.setProperty('--done', String(done));
  rise($('.who'), out5(prog(t, 22.15, 22.6)), 12, 0);
  b.answer.forEach((el, i) => {
    const a = 22.35 + i * 0.065;
    const k = out(prog(t, a, a + 0.22));
    el.style.opacity = String(k);
    el.style.filter = k < 1 ? `blur(${(1 - k) * 4}px)` : '';
  });

  // ----- logo -----
  (['pink', 'orange', 'blue'] as const).forEach((c, i) => {
    const k = out5(prog(t, 24.45 + i * 0.16, 24.45 + i * 0.16 + 0.95));
    const el = $(`#leaf-${c}`);
    el.style.opacity = String(k);
    el.style.transform = `translateY(${(1 - k) * 70}px)`;
  });
  const pk = out5(prog(t, 25.05, 25.7));
  const p = $('#logo-p');
  p.style.opacity = String(pk);
  p.style.transform = `translateX(${(1 - pk) * -16}px)`;
  rise($('#wordmark'), out5(prog(t, 25.35, 26.15)), 22, 10);
  rise($('#tagline'), out5(prog(t, 25.75, 26.5)), 16, 6);

  // ----- headlines -----
  for (const { el, words: ws, h } of b.heads) {
    const gone = io(prog(t, h.out, h.out + 0.45));
    const live = t > h.in - 0.01 && gone < 1;
    el.style.visibility = live ? 'visible' : 'hidden';
    if (!live) continue;
    el.style.opacity = String(1 - gone);
    el.style.transform = `translateY(${-gone * 14}px)`;
    const step = h.stagger ?? 0.07;
    ws.forEach((w, i) => rise(w, out(prog(t, h.in + i * step, h.in + i * step + 0.85))));
  }
}

// ---------- boot ----------
declare global {
  interface Window {
    render: (t: number) => void;
    ready: Promise<number>;
  }
}
window.ready = (async () => {
  await Promise.all(
    [
      '400 36px "Inter Variable"',
      '600 36px "Inter Variable"',
      '600 78px "Archivo Variable"',
      '900 200px "Archivo Variable"',
    ].map((f) => document.fonts.load(f)),
  );
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
  built = build();
  window.render = render;
  const q = new URLSearchParams(location.search);
  if (q.has('play')) {
    const start = performance.now();
    const loop = () => {
      render(((performance.now() - start) / 1000) % DURATION);
      requestAnimationFrame(loop);
    };
    loop();
  } else render(Number(q.get('t') ?? 0));
  return DURATION;
})();

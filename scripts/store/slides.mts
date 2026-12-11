// Store slides: 1920Ã—1080 layouts (rendered at 2x) around raw app captures. Copy = the theses of projectory.website.

export interface Assets {
  fonts: string;
  raw: string;
  icon: string;
}

type Bg = 'blue' | 'amber' | 'ink' | 'pink' | 'sky';
interface Window {
  shot: string;
  theme: 'light' | 'dark';
  /** Raw capture size in CSS pixels. */
  w: number;
  h: number;
}
export interface Slide {
  name: string;
  bg: Bg;
  layout: 'top' | 'left' | 'claude' | 'closer';
  eyebrow?: string;
  title: string;
  accent?: string;
  sub?: string;
  window?: Window;
  points?: string[];
}

// prettier-ignore
export const SLIDES: Slide[] = [
  {
    name: 'one-window', bg: 'blue', layout: 'top',
    eyebrow: 'Free',
    title: 'All your projects', accent: 'in one window',
    window: { shot: 'list', theme: 'light', w: 1440, h: 940 },
  },
  {
    name: 'one-card', bg: 'amber', layout: 'left',
    title: 'Everything about a project on one card',
    sub: 'Production and staging links, the Supabase project, the Figma file, notes and git. Claude reads the same card.',
    points: ['Links', 'Notes', 'Git', 'Services + MCP ids'],
    window: { shot: 'card', theme: 'light', w: 1440, h: 1000 },
  },
  {
    name: 'claude', bg: 'ink', layout: 'claude',
    title: 'Claude already', accent: 'knows your projects',
    sub: 'Projectory includes a local MCP server. Claude looks up the folder, ids and notes by itself, and saves a note or a link when you ask.',
  },
  {
    name: 'finds-projects', bg: 'pink', layout: 'top',
    title: 'Point it at your projects folder',
    sub: 'It finds every project and reads the stack with versions: Next.js, Expo, Laravel, Unity, Godot and many more.',
    window: { shot: 'scan', theme: 'light', w: 1440, h: 900 },
  },
  {
    name: 'git', bg: 'sky', layout: 'left',
    title: 'See where every repo stands',
    sub: 'Branch, uncommitted files, unpushed commits and recent history. Projectory only reads git and never changes your repo.',
    window: { shot: 'git', theme: 'dark', w: 1440, h: 900 },
  },
  {
    name: 'ctrl-k', bg: 'ink', layout: 'top',
    title: 'Open any project from the keyboard',
    sub: 'Ctrl+K, a few letters, Enter. Ctrl+Enter opens the folder in your editor.',
    window: { shot: 'palette', theme: 'dark', w: 1440, h: 900 },
  },
  {
    name: 'start', bg: 'blue', layout: 'closer',
    title: 'Set up in', accent: 'about a minute',
    sub: 'Free and open source, MIT license.',
  },
];

// prettier-ignore
const PALETTE: Record<Bg, { bg: string; glow: string; dot: string; text: string; accent: string; sub: string }> = {
  blue:  { bg: '#0a8cf0', glow: '#47b4ff', dot: 'rgba(255,255,255,.13)', text: '#ffffff', accent: '#ffc531', sub: 'rgba(255,255,255,.86)' },
  amber: { bg: '#ffb81f', glow: '#ffd36b', dot: 'rgba(60,35,0,.10)',     text: '#2a1d05', accent: '#ffffff', sub: 'rgba(42,29,5,.78)' },
  ink:   { bg: '#111318', glow: '#1d3b66', dot: 'rgba(255,255,255,.07)', text: '#ffffff', accent: '#3fb0ff', sub: 'rgba(255,255,255,.72)' },
  pink:  { bg: '#e0508d', glow: '#ff86b8', dot: 'rgba(255,255,255,.12)', text: '#ffffff', accent: '#ffd23f', sub: 'rgba(255,255,255,.88)' },
  sky:   { bg: '#e8f4ff', glow: '#ffffff', dot: 'rgba(0,80,160,.09)',    text: '#14223a', accent: '#0a8cf0', sub: 'rgba(20,34,58,.72)' },
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function appWindow(win: Window, a: Assets, width: number, extraClass = ''): string {
  const scale = width / win.w;
  const dark = win.theme === 'dark';
  // Windows draws the caption buttons in the empty right end of the app's own title bar (48 px).
  const caption = `<div class="caption" style="height:${48 * scale}px;color:${dark ? '#e8e8e8' : '#3a3a3a'}">
    <span style="width:${46 * scale}px">${glyph('min')}</span><span style="width:${46 * scale}px">${glyph('max')}</span><span style="width:${46 * scale}px">${glyph('close')}</span></div>`;
  return `<div class="window ${dark ? 'window--dark' : ''} ${extraClass}" style="width:${width}px;height:${win.h * scale}px">
    <img src="${a.raw}/${win.shot}-${win.theme}.png" style="width:${width}px">${caption}</div>`;
}

function glyph(kind: 'min' | 'max' | 'close'): string {
  const d = { min: 'M1 6h10', max: 'M1.5 1.5h9v9h-9z', close: 'M1.5 1.5l9 9M10.5 1.5l-9 9' }[kind];
  return `<svg viewBox="0 0 12 12" width="11" height="11"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;
}

function headline(s: Slide, size: number): string {
  return `<h1 style="font-size:${size}px">${esc(s.title)}${s.accent ? `<span class="accent">${esc(s.accent)}</span>` : ''}</h1>`;
}

function body(s: Slide, a: Assets): string {
  switch (s.layout) {
    case 'top':
      return `<div class="top">
        ${s.eyebrow ? `<div class="eyebrow"><span class="logo"><img src="${a.icon}"></span>${esc(s.eyebrow)}<i></i>Windows<i></i>Works with Claude</div>` : ''}
        ${headline(s, s.accent ? 92 : s.title.length > 28 ? 80 : 92)}
        ${s.sub ? `<p class="sub">${esc(s.sub)}</p>` : ''}
      </div>
      <div class="stage-top">${appWindow(s.window!, a, 1480)}</div>`;
    case 'left':
      return `<div class="left">
        ${headline(s, s.title.length > 24 ? 68 : 84)}
        ${s.sub ? `<p class="sub">${esc(s.sub)}</p>` : ''}
        ${s.points ? `<div class="points">${s.points.map((p) => `<span>${esc(p)}</span>`).join('')}</div>` : ''}
      </div>
      <div class="stage-left">${appWindow(s.window!, a, 1240)}</div>`;
    case 'claude':
      return claude(s, a);
    case 'closer':
      return closer(s, a);
  }
}

function claude(s: Slide, a: Assets): string {
  // The MCP section of Settings, cropped from the dark capture (CSS px of the 1440-wide raw image).
  const crop = { x: 322, y: 372, w: 792, h: 292 };
  const k = 760 / crop.w;
  return `<div class="left left--claude">
      ${headline(s, 76)}
      <p class="sub">${esc(s.sub!)}</p>
      <div class="tools">
        <div><code>list_projects</code><span>every project: status, stack, folder, last activity</span></div>
        <div><code>get_project</code><span>the full card: links, services with MCP ids, notes, live git</span></div>
        <div><code>search</code><span>across projects, services, notes and READMEs</span></div>
        <div><code>add_note · add_link · add_tool</code><span>only when you ask, and it never deletes anything</span></div>
      </div>
    </div>
    <div class="claude-stage">
      <div class="chat">
        <div class="msg msg--you"><b>You</b>Check last night's sign-ups in Glisk's database.</div>
        <div class="call"><span class="ok"></span><code>projectory</code> get_project <em>"Glisk"</em></div>
        <div class="call"><span class="ok"></span><code>supabase</code> execute_sql <em>project: glisk-prod</em></div>
        <div class="msg msg--claude"><b>Claude</b>Glisk is in <code>~\\Projects\\Personal\\glisk</code>, and its database is Supabase project
          <code>glisk-prod</code>. I queried it: 41 sign-ups since midnight.</div>
      </div>
      <div class="panel" style="width:${crop.w * k}px;height:${crop.h * k}px">
        <img src="${a.raw}/settings-dark.png" style="width:${1440 * k}px;left:${-crop.x * k}px;top:${-crop.y * k}px">
      </div>
    </div>`;
}

function closer(s: Slide, a: Assets): string {
  const steps = [
    ['01', 'Choose your projects folder', 'One or several. A whole disk works too.'],
    ['02', 'Keep the ones you want', 'Everything found is selected. Untick old experiments.'],
    ['03', 'Connect Claude', 'One click for Claude Code or Claude Desktop.'],
  ];
  const keys = [
    ['Ctrl', 'K', 'Jump to any project'],
    ['Ctrl', 'O', 'Open in your editor'],
    ['Ctrl', 'N', 'New idea, no folder yet'],
    ['', '/', 'Search projects, services, notes'],
  ];
  return `<div class="closer">
    <span class="big-icon"><img src="${a.icon}"></span>
    ${headline(s, 104)}
    <p class="sub">${esc(s.sub!)}</p>
    <div class="steps">${steps.map(([n, t, d]) => `<div><em>${n}</em><b>${t}</b><span>${d}</span></div>`).join('')}</div>
    <div class="keys">${keys.map(([m, k, d]) => `<div>${m ? `<kbd>${m}</kbd>` : ''}<kbd>${k}</kbd><span>${d}</span></div>`).join('')}</div>
  </div>`;
}

export function slideHtml(s: Slide, a: Assets): string {
  const p = PALETTE[s.bg];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face{font-family:Archivo;src:url(${a.fonts}/archivo/files/archivo-latin-wdth-normal.woff2) format('woff2');font-weight:100 900;font-stretch:62% 125%}
  @font-face{font-family:Inter;src:url(${a.fonts}/inter/files/inter-latin-wght-normal.woff2) format('woff2');font-weight:100 900}
  *{box-sizing:border-box;margin:0}
  html,body{width:1920px;height:1080px;overflow:hidden}
  body{position:relative;font-family:Inter,sans-serif;color:${p.text};background:${p.bg};-webkit-font-smoothing:antialiased}
  body::before{content:'';position:absolute;inset:0;background:radial-gradient(circle,${p.dot} 1.6px,transparent 1.8px) 0 0/28px 28px}
  body::after{content:'';position:absolute;width:1400px;height:1000px;left:50%;top:-420px;transform:translateX(-50%);
    background:radial-gradient(closest-side,${p.glow},transparent);opacity:.55;pointer-events:none}
  .top,.left,.closer,.stage-top,.stage-left,.claude-stage{position:absolute;z-index:1}
  h1{text-wrap:balance;font-family:Archivo;font-weight:800;font-stretch:108%;letter-spacing:-.035em;line-height:.98}
  .accent{display:block;text-wrap:balance;color:${p.accent}}
  .sub{text-wrap:pretty;font-size:28px;line-height:1.42;color:${p.sub};font-weight:450}
  code{font-family:'Cascadia Code',Consolas,monospace}

  .top{left:0;right:0;top:78px;text-align:center;display:flex;flex-direction:column;align-items:center}
  .top .sub{max-width:1180px;margin-top:22px}
  .eyebrow{display:inline-flex;align-items:center;gap:14px;padding:7px 24px 7px 7px;border-radius:999px;margin-bottom:30px;
    background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.28);font-size:21px;font-weight:550;backdrop-filter:blur(6px)}
  .eyebrow .logo{width:46px;height:46px;border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,.15)}
  .eyebrow .logo img{width:32px;height:32px}
  .eyebrow i{width:5px;height:5px;border-radius:50%;background:currentColor;opacity:.6}
  .stage-top{left:50%;transform:translateX(-50%);top:${s.accent || s.eyebrow ? 418 : 340}px}

  .left{left:110px;top:0;bottom:0;width:660px;display:flex;flex-direction:column;justify-content:center}
  .left .sub{margin-top:30px}
  .stage-left{left:820px;top:120px}
  .points{display:flex;flex-wrap:wrap;gap:12px;margin-top:38px}
  .points span{font-size:21px;font-weight:600;padding:10px 18px;border-radius:12px;background:rgba(255,255,255,.55);border:1px solid rgba(255,255,255,.8)}

  .window{position:relative;border-radius:16px;overflow:hidden;background:#fff;
    box-shadow:0 2px 0 rgba(255,255,255,.4) inset,0 50px 120px -20px rgba(0,0,0,.45),0 18px 40px -10px rgba(0,0,0,.25);outline:1px solid rgba(0,0,0,.12)}
  .window--dark{background:#141414;outline-color:rgba(255,255,255,.14)}
  .window img{display:block}
  .caption{position:absolute;top:0;right:0;display:flex}
  .caption span{display:flex;align-items:center;justify-content:center}

  .left--claude{width:700px}
  .tools{margin-top:40px;display:flex;flex-direction:column;gap:14px}
  .tools div{display:flex;flex-direction:column;gap:4px;padding:16px 20px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09)}
  .tools code{font-size:21px;color:#7cc8ff;font-weight:600}
  .tools span{font-size:19px;color:rgba(255,255,255,.66)}
  .claude-stage{left:900px;top:110px;width:900px;display:flex;flex-direction:column;align-items:flex-end;gap:28px}
  .chat{width:880px;padding:34px;border-radius:22px;background:#1b1d23;border:1px solid rgba(255,255,255,.1);
    box-shadow:0 50px 120px -20px rgba(0,0,0,.7);display:flex;flex-direction:column;gap:16px;font-size:22px;line-height:1.5}
  .msg b{display:block;font-size:16px;letter-spacing:.06em;text-transform:uppercase;margin-bottom:6px;opacity:.6;font-weight:650}
  .msg--you{align-self:flex-end;max-width:640px;background:#0a8cf0;color:#fff;padding:16px 22px;border-radius:18px 18px 4px 18px}
  .msg--you b{opacity:.8}
  .msg--claude{color:rgba(255,255,255,.92);padding:6px 4px 0}
  .msg--claude code{font-size:19px;background:rgba(255,255,255,.08);padding:2px 7px;border-radius:6px;color:#ffd27a}
  .call{display:flex;align-items:center;gap:12px;font-size:19px;color:rgba(255,255,255,.75);padding:11px 16px;border-radius:12px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
  .call code{color:#7cc8ff;font-weight:600}
  .call em{font-style:normal;color:rgba(255,255,255,.5)}
  .ok{width:20px;height:20px;border-radius:50%;background:#6cc04a;position:relative;flex:none}
  .ok::after{content:'';position:absolute;left:6px;top:3px;width:5px;height:10px;border:solid #111;border-width:0 2.5px 2.5px 0;transform:rotate(45deg)}
  .panel{position:relative;overflow:hidden;border-radius:18px;box-shadow:0 40px 100px -20px rgba(0,0,0,.8);outline:1px solid rgba(255,255,255,.12);margin-right:-40px}
  .panel img{position:absolute;max-width:none}

  .closer{inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
  .big-icon{width:168px;height:168px;margin-bottom:34px;border-radius:40px;background:#fff;display:grid;place-items:center;box-shadow:0 24px 50px -12px rgba(0,0,0,.35)}
  .big-icon img{width:124px;height:124px}
  .closer .sub{margin-top:22px}
  .steps{display:flex;gap:22px;margin-top:56px}
  .steps div{width:430px;padding:26px 28px;border-radius:20px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.25);text-align:left;display:flex;flex-direction:column;gap:6px}
  .steps em{font-style:normal;font-family:Archivo;font-weight:800;font-size:22px;color:${p.accent}}
  .steps b{font-size:25px;font-weight:650}
  .steps span{font-size:19px;color:${p.sub}}
  .keys{display:flex;gap:34px;margin-top:40px;font-size:19px;color:${p.sub}}
  .keys div{display:flex;align-items:center;gap:7px}
  .keys span{margin-left:6px}
  kbd{font:600 17px Inter;padding:5px 10px;border-radius:8px;background:rgba(255,255,255,.95);color:#0a5fa8;box-shadow:0 3px 0 rgba(0,0,0,.18)}
  </style></head><body>${body(s, a)}</body></html>`;
}

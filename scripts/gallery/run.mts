// Screenshot gallery + accessibility audit of every designed screen state, in both themes.
//
//   npm run gallery            -> .gallery/index.html
//   npm run gallery -- card    -> only shots whose name contains "card"
//
// The renderer runs in a real Chromium (installed Edge, or Playwright's Chromium) against a fake
// window.bridge (scripts/gallery/mock-bridge.ts). Each shot: load scenario, perform steps, screenshot,
// run axe-core. In the light theme it also records the Tab order and the accessibility tree.
import AxeBuilder from '@axe-core/playwright';
import react from '@vitejs/plugin-react';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const outDir = path.join(repo, '.gallery');
const THEMES = ['light', 'dark'] as const;
type Theme = (typeof THEMES)[number];

interface Shot {
  name: string;
  title: string;
  scenario: string;
  steps?: (page: Page) => Promise<void>;
  height?: number;
  /** The scenario crashes on purpose: don't report its console errors. */
  expectErrors?: boolean;
}

const openFirstProject = (page: Page) => page.locator('[data-project]').first().click();
const openSettings = (page: Page) => page.getByRole('button', { name: 'Settings', exact: true }).click();
const findProjects = (page: Page) => page.getByRole('button', { name: 'Find projects' }).click();
const inCard = (then?: (page: Page) => Promise<unknown>) => async (page: Page) => {
  await openFirstProject(page);
  await page.locator('.project, .stage').first().waitFor();
  await page.waitForTimeout(300);
  await then?.(page);
};
const openTab = (name: 'Git' | 'Settings') => (page: Page) =>
  page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
const inTab = (name: 'Git' | 'Settings', then?: (page: Page) => Promise<unknown>) =>
  inCard(async (p) => {
    await openTab(name)(p);
    await then?.(p);
  });
/** Selects the second line of the open note, so the formatting bubble shows. */
const selectNoteText = async (p: Page) => {
  const line = p.locator('.note-body > p').nth(1);
  await line.click();
  await p.keyboard.press('End');
  await p.keyboard.press('Shift+Home');
};

const SHOTS: Shot[] = [
  { name: 'app-loading', title: 'App: loading', scenario: 'app-loading' },
  { name: 'app-crashed', title: 'App: render error (error boundary)', scenario: 'app-crashed', expectErrors: true },

  { name: 'onboarding-folders', title: 'Onboarding 1: suggested folders', scenario: 'onboarding-folders' },
  { name: 'onboarding-folders-none', title: 'Onboarding 1: no folder suggested', scenario: 'onboarding-folders-none' },
  {
    name: 'onboarding-scanning',
    title: 'Onboarding 2: scanning',
    scenario: 'onboarding-scanning',
    steps: async (p) => {
      await findProjects(p);
      await p.getByText(/Found 4 projects/).waitFor();
    },
  },
  {
    name: 'onboarding-results',
    title: 'Onboarding 2: scan results',
    scenario: 'onboarding-results',
    steps: async (p) => {
      await findProjects(p);
      await p.locator('.results').waitFor({ timeout: 5000 });
    },
  },
  {
    name: 'onboarding-results-none',
    title: 'Onboarding 2: nothing found',
    scenario: 'onboarding-results-none',
    steps: async (p) => {
      await findProjects(p);
      await p.getByText('No projects found!').waitFor({ timeout: 5000 });
    },
  },
  {
    name: 'onboarding-mcp',
    title: 'Onboarding 3: connect Claude (MCP not connected)',
    scenario: 'onboarding-mcp',
    steps: (p) => p.getByRole('button', { name: 'Skip' }).click(),
  },

  { name: 'list-loading', title: 'List: loading', scenario: 'list-loading' },
  { name: 'list-empty', title: 'List: no projects yet', scenario: 'list-empty' },
  { name: 'list', title: 'List: folder cards, grouped by folder', scenario: 'list', height: 1300 },
  { name: 'list-rows', title: 'List: rows', scenario: 'list-rows', height: 1000 },
  {
    name: 'list-scrolled',
    title: 'List: scrolled, projects show blurred through the sticky bar',
    scenario: 'list',
    steps: (p) => p.locator('.content').evaluate((el) => el.scrollTo(0, 160)),
  },
  { name: 'list-by-status', title: 'List: grouped by status', scenario: 'list-by-status', height: 1300 },
  {
    name: 'list-keyboard',
    title: 'List: keyboard selection',
    scenario: 'list-rows',
    height: 1000,
    steps: async (p) => {
      await p.keyboard.press('ArrowDown');
      await p.keyboard.press('ArrowDown');
    },
  },
  {
    name: 'list-filter-popover',
    title: 'List: filter popover',
    scenario: 'list',
    steps: (p) => p.getByRole('button', { name: 'Filters' }).click(),
  },
  {
    name: 'list-filtered',
    title: 'List: filters applied',
    scenario: 'list',
    steps: async (p) => {
      await p.getByRole('button', { name: 'Filters' }).click();
      await p.locator('.filter-option', { hasText: 'Active' }).click();
      await p.locator('.filter-option', { hasText: 'Paused' }).click();
      await p.getByRole('button', { name: 'Apply' }).click();
    },
  },
  {
    name: 'list-no-results',
    title: 'List: nothing found',
    scenario: 'list',
    steps: (p) => p.getByRole('textbox', { name: 'Search' }).fill('kubernetes'),
  },
  {
    name: 'palette',
    title: 'Quick switcher',
    scenario: 'list',
    steps: (p) => p.getByRole('button', { name: /View projects/ }).click(),
  },
  {
    name: 'palette-no-results',
    title: 'Quick switcher: nothing found',
    scenario: 'list',
    steps: async (p) => {
      await p.getByRole('button', { name: /View projects/ }).click();
      await p.getByRole('textbox', { name: 'Quick switcher' }).fill('qqqq');
    },
  },
  {
    name: 'new-idea',
    title: 'New idea dialog',
    scenario: 'list',
    steps: (p) => p.getByRole('button', { name: 'Idea', exact: true }).click(),
  },
  { name: 'crash-dialog', title: 'Crash report dialog', scenario: 'list-crash-dialog' },

  { name: 'card-loading', title: 'Card: loading', scenario: 'card-loading', steps: openFirstProject },
  { name: 'card-not-found', title: 'Card: project not found', scenario: 'card-not-found', steps: openFirstProject },
  {
    name: 'card-full',
    title: 'Card, Notes tab: everything filled, missing tool, broken service link',
    scenario: 'card-full',
    steps: inCard(),
    height: 1100,
  },
  {
    name: 'card-git',
    title: 'Card, Git tab: uncommitted files with line counts, unpushed commits',
    scenario: 'card-full',
    steps: inTab('Git'),
    height: 1100,
  },
  {
    name: 'card-git-all-changes',
    title: 'Card, Git tab: all uncommitted files',
    scenario: 'card-full',
    steps: inTab('Git', (p) => p.getByRole('button', { name: 'Show all' }).click()),
    height: 1200,
  },
  {
    name: 'card-settings',
    title: 'Card, Settings tab',
    scenario: 'card-full',
    steps: inTab('Settings'),
    height: 1500,
  },
  {
    name: 'card-agent-doc',
    title: 'Card, Notes tab: CLAUDE.md from the project folder, read-only',
    scenario: 'card-full',
    steps: inCard((p) => p.getByRole('button', { name: /^CLAUDE\.md/ }).click()),
    height: 1100,
  },
  {
    name: 'card-notes-list-hidden',
    title: 'Card, Notes tab: list of notes hidden',
    scenario: 'card-full',
    steps: inCard((p) => p.getByRole('button', { name: 'Hide notes list' }).click()),
  },
  {
    name: 'card-note-format',
    title: 'Card: selected text, formatting toolbar',
    scenario: 'card-full',
    steps: inCard(selectNoteText),
  },
  {
    name: 'card-note-slash',
    title: 'Card: "/" menu of blocks',
    scenario: 'card-full',
    steps: inCard(async (p) => {
      await p.locator('.note-body > p').nth(1).click();
      await p.keyboard.press('End');
      await p.keyboard.press('Enter');
      await p.keyboard.type('/');
    }),
  },
  {
    name: 'card-empty',
    title: 'Card: empty (no links, tools, services, notes, git)',
    scenario: 'card-empty',
    steps: inCard(),
    height: 1400,
  },
  {
    name: 'card-no-folder',
    title: 'Card: no folder (idea)',
    scenario: 'card-no-folder',
    steps: inCard(),
    height: 1400,
  },
  {
    name: 'card-folder-missing',
    title: 'Card: folder missing',
    scenario: 'card-folder-missing',
    steps: inCard(),
    height: 1400,
  },
  {
    name: 'card-git-unreadable',
    title: 'Card: git present but unreadable',
    scenario: 'card-git-unreadable',
    steps: inTab('Git'),
    height: 1400,
  },
  {
    name: 'card-no-commits',
    title: 'Card: repository without commits',
    scenario: 'card-no-commits',
    steps: inTab('Git'),
    height: 1400,
  },
  {
    name: 'card-status-menu',
    title: 'Card: status menu',
    scenario: 'card-full',
    steps: inCard((p) => p.locator('.status-select').click()),
  },
  {
    name: 'card-more-menu',
    title: 'Card: "More" menu',
    scenario: 'card-full',
    steps: inCard((p) => p.getByRole('button', { name: 'More', exact: true }).click()),
  },
  {
    name: 'card-delete-confirm',
    title: 'Card: delete confirmation',
    scenario: 'card-full',
    steps: inCard(async (p) => {
      await p.getByRole('button', { name: 'More', exact: true }).click();
      await p.getByRole('menuitem', { name: 'Delete project' }).click();
    }),
  },
  {
    name: 'card-commits-expanded',
    title: 'Card, Git tab: commits expanded',
    scenario: 'card-full',
    height: 1500,
    steps: inTab('Git', (p) => p.getByRole('button', { name: 'Show more commits' }).click()),
  },
  {
    name: 'card-tool-dialog',
    title: 'Card: tool details (missing)',
    scenario: 'card-full',
    steps: inCard((p) => p.getByRole('button', { name: 'Details: Figma desktop' }).click()),
  },
  {
    name: 'card-add-tool',
    title: 'Card: add tool (with a deleted one to add back)',
    scenario: 'card-full',
    steps: inCard((p) => p.getByRole('button', { name: 'Add tool' }).click()),
  },
  {
    name: 'card-service-dialog',
    title: 'Card: service details',
    scenario: 'card-full',
    steps: inCard((p) => p.getByRole('button', { name: 'Details: Supabase' }).click()),
  },
  {
    name: 'card-add-service',
    title: 'Card: add service',
    scenario: 'card-empty',
    steps: inCard((p) => p.locator('.project__rail').getByRole('button', { name: 'Add service' }).click()),
  },
  {
    name: 'card-link-dialog',
    title: 'Card: add link',
    scenario: 'card-full',
    steps: inCard((p) => p.locator('.app-links').getByRole('button', { name: 'Add link' }).click()),
  },

  {
    name: 'settings',
    title: 'Settings: MCP connected / needs update',
    scenario: 'settings',
    steps: openSettings,
    height: 1300,
  },
  {
    name: 'settings-empty',
    title: 'Settings: no folders, Desktop not installed, manual setup',
    scenario: 'settings-empty',
    height: 1500,
    steps: async (p) => {
      await openSettings(p);
      await p.getByRole('button', { name: 'Other client or manual setup' }).click();
    },
  },
];

// Token pairs worth a contrast check. Text needs 4.5:1 (AA), non-text UI 3:1 (WCAG 1.4.11).
// The dotted background is decoration: listed for information, it has no required ratio.
const TOKEN_PAIRS: { fg: string; bg: string; kind: 'text' | 'ui' | 'info' }[] = [
  { fg: '--text-2', bg: '--bg', kind: 'text' },
  { fg: '--text-2', bg: '--surface', kind: 'text' },
  { fg: '--text-3', bg: '--bg', kind: 'text' },
  { fg: '--text-3', bg: '--canvas', kind: 'text' },
  { fg: '--text-3', bg: '--surface', kind: 'text' },
  { fg: '--text-3', bg: '--surface-2', kind: 'text' },
  { fg: '--text-3', bg: '--surface-active', kind: 'text' },
  { fg: '--text-on-accent', bg: '--accent', kind: 'text' },
  { fg: '--accent', bg: '--surface', kind: 'text' },
  { fg: '--red-text', bg: '--surface', kind: 'text' },
  { fg: '--green-text', bg: '--green-surface', kind: 'text' },
  { fg: '--pink-text', bg: '--pink-surface', kind: 'text' },
  { fg: '--orange-text', bg: '--orange-surface', kind: 'text' },
  { fg: '--blue-text', bg: '--blue-surface', kind: 'text' },
  { fg: '--gray-text', bg: '--gray-surface', kind: 'text' },
  { fg: '--green', bg: '--surface', kind: 'ui' },
  { fg: '--pink', bg: '--surface', kind: 'ui' },
  { fg: '--orange', bg: '--surface', kind: 'ui' },
  { fg: '--blue', bg: '--surface', kind: 'ui' },
  { fg: '--gray', bg: '--surface', kind: 'ui' },
  { fg: '--border-input', bg: '--surface', kind: 'ui' },
  { fg: '--canvas-dot', bg: '--canvas', kind: 'info' },
];

interface AxeIssue {
  id: string;
  impact: string;
  help: string;
  url: string;
  /** false = axe best practice only, not a WCAG success criterion. */
  wcag: boolean;
  nodes: { target: string; html: string; detail: string }[];
}
interface FocusStop {
  label: string;
  visible: boolean;
}
interface Result {
  shot: Shot;
  theme: Theme;
  file: string;
  axe: AxeIssue[];
  errors: string[];
  focus?: FocusStop[];
  tree?: string;
}

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'msedge' });
  } catch {
    return chromium.launch(); // needs `npx playwright install chromium`
  }
}

async function focusOrder(page: Page): Promise<FocusStop[]> {
  const stops: FocusStop[] = [];
  const seen = new Set<unknown>();
  // Without this, styles read right after blur are still mid-transition.
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important}' });
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const name =
        el.getAttribute('aria-label') ||
        (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent) ||
        el.closest('label')?.textContent ||
        el.textContent ||
        el.getAttribute('placeholder') ||
        el.getAttribute('title') ||
        '';
      const role = el.getAttribute('role') || el.tagName.toLowerCase();
      // Visible focus = the element or a close ancestor (focus-within wrappers) looks different when blurred.
      const chain = [
        el,
        el.parentElement,
        el.parentElement?.parentElement,
        el.parentElement?.parentElement?.parentElement,
      ].filter(Boolean) as HTMLElement[];
      const look = () =>
        chain
          .map((n) => {
            const s = getComputedStyle(n);
            return `${s.outlineStyle}${s.outlineWidth}${s.boxShadow}${s.borderColor}${s.backgroundColor}`;
          })
          .join('|');
      const focused = look();
      el.blur();
      const blurred = look();
      el.focus();
      const visible = focused !== blurred;
      const key = el.dataset.galleryKey || (el.dataset.galleryKey = String(Math.random()));
      return { key, label: `${role}: ${name.replace(/\s+/g, ' ').trim().slice(0, 70) || '(no name)'}`, visible };
    });
    if (!stop || seen.has(stop.key)) break;
    seen.add(stop.key);
    stops.push({ label: stop.label, visible: stop.visible });
  }
  return stops;
}

function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const m = hex.trim().replace('#', '');
    const rgb = [0, 2, 4].map((i) => parseInt(m.slice(i, i + 2), 16) / 255);
    const [r, g, bl] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function main() {
  const filter = process.argv[2];
  const shots = filter ? SHOTS.filter((s) => s.name.includes(filter)) : SHOTS;

  const server = await createServer({
    configFile: false,
    root: here,
    plugins: [react()],
    logLevel: 'error',
    server: { port: 5199, strictPort: false, fs: { allow: [repo] } },
  });
  await server.listen();
  const base = server.resolvedUrls!.local[0];

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(path.join(outDir, 'shots'), { recursive: true });

  const browser = await launch();
  const results: Result[] = [];
  const tokens: Record<Theme, Record<string, string>> = { light: {}, dark: {} };

  for (const shot of shots) {
    for (const theme of THEMES) {
      // axe needs a page from an explicit context.
      const context = await browser.newContext({ viewport: { width: 1280, height: shot.height ?? 820 } });
      const page = await context.newPage();
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const errors: string[] = [];
      if (!shot.expectErrors) {
        page.on('pageerror', (e) => errors.push(e.message));
        page.on(
          'console',
          (m) => m.type() === 'error' && !m.location().url.endsWith('/favicon.ico') && errors.push(m.text()),
        );
      }

      const r: Result = { shot, theme, file: `shots/${shot.name}-${theme}.png`, axe: [], errors };
      try {
        await page.goto(`${base}?scenario=${shot.scenario}`);
        await page.locator('#root > *').first().waitFor();
        await page.waitForTimeout(300);
        await shot.steps?.(page);
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(outDir, r.file) });

        if (!tokens[theme]['--bg']) {
          tokens[theme] = await page.evaluate(
            (names) => {
              const cs = getComputedStyle(document.documentElement);
              return Object.fromEntries(names.map((n) => [n, cs.getPropertyValue(n).trim()]));
            },
            [...new Set(TOKEN_PAIRS.flatMap((p) => [p.fg, p.bg]))],
          );
        }

        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
          .analyze();
        r.axe = axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact ?? 'minor',
          help: v.help,
          url: v.helpUrl,
          wcag: v.tags.some((t) => /^wcag\d/.test(t)),
          nodes: v.nodes.map((n) => {
            const d = n.any[0]?.data as
              | { contrastRatio?: number; fgColor?: string; bgColor?: string; expectedContrastRatio?: string }
              | undefined;
            return {
              target: n.target.join(' '),
              html: n.html.slice(0, 200),
              detail: d?.contrastRatio
                ? `${d.fgColor} on ${d.bgColor}: ${d.contrastRatio} (needs ${d.expectedContrastRatio})`
                : (n.failureSummary?.split('\n').slice(1).join(' ').trim() ?? ''),
            };
          }),
        }));

        if (theme === 'light') {
          r.tree = await page.locator('body').ariaSnapshot();
          r.focus = await focusOrder(page);
        }
      } catch (err) {
        errors.push(`GALLERY: ${(err as Error).message.split('\n')[0]}`);
        await page.screenshot({ path: path.join(outDir, r.file) }).catch(() => {});
      }
      results.push(r);
      await context.close();
      const n = r.axe.reduce((s, v) => s + v.nodes.length, 0);
      process.stdout.write(
        `${shot.name.padEnd(26)} ${theme.padEnd(5)} axe: ${r.axe.length} rules / ${n} nodes${errors.length ? `  errors: ${errors.length}` : ''}\n`,
      );
    }
  }

  await browser.close();
  await server.close();
  writeFileSync(path.join(outDir, 'index.html'), report(results, tokens));
  writeFileSync(
    path.join(outDir, 'results.json'),
    JSON.stringify(
      results.map(({ shot, ...r }) => ({ shot: shot.name, ...r })),
      null,
      2,
    ),
  );
  process.stdout.write(`\nGallery: ${path.join(outDir, 'index.html')}\n`);
}

function report(results: Result[], tokens: Record<Theme, Record<string, string>>): string {
  const IMPACT = ['critical', 'serious', 'moderate', 'minor'];
  // Unique rules across all shots.
  const rules = new Map<string, { issue: AxeIssue; where: Set<string>; nodes: number }>();
  for (const r of results)
    for (const v of r.axe) {
      const e = rules.get(v.id) ?? { issue: v, where: new Set(), nodes: 0 };
      e.where.add(`${r.shot.name} (${r.theme})`);
      e.nodes += v.nodes.length;
      rules.set(v.id, e);
    }
  const ruleRows = [...rules.values()]
    .sort((a, b) => IMPACT.indexOf(a.issue.impact) - IMPACT.indexOf(b.issue.impact) || b.nodes - a.nodes)
    .map(
      (e) =>
        `<tr><td><span class="imp imp--${e.issue.impact}">${e.issue.impact}</span></td><td><a href="${e.issue.url}">${e.issue.id}</a>${e.issue.wcag ? ' <b>WCAG</b>' : ' <span class="sub">best practice</span>'}<div class="sub">${esc(e.issue.help)}</div></td><td>${e.nodes}</td><td class="sub">${[...e.where].map(esc).join(', ')}</td></tr>`,
    )
    .join('');

  const tokenRows = TOKEN_PAIRS.map((p) => {
    const need = p.kind === 'text' ? 4.5 : p.kind === 'ui' ? 3 : 0;
    const cells = THEMES.map((t) => {
      const fg = tokens[t][p.fg];
      const bg = tokens[t][p.bg];
      if (!/^#[0-9a-f]{6}$/i.test(fg ?? '') || !/^#[0-9a-f]{6}$/i.test(bg ?? '')) return '<td>â€”</td>';
      const c = contrast(fg, bg);
      return `<td class="${c >= need ? 'ok' : 'bad'}"><span class="sw" style="background:${bg};color:${fg}">Aa â—</span> ${c.toFixed(2)}</td>`;
    }).join('');
    return `<tr><td class="mono">${p.fg}</td><td class="mono">${p.bg}</td><td>${p.kind === 'text' ? 'text 4.5' : p.kind === 'ui' ? 'UI 3.0' : 'decoration'}</td>${cells}</tr>`;
  }).join('');

  const names = [...new Set(results.map((r) => r.shot.name))];
  const sections = names
    .map((name) => {
      const pair = results.filter((r) => r.shot.name === name);
      const light = pair.find((r) => r.theme === 'light')!;
      const cols = pair
        .map((r) => {
          const nodes = r.axe.reduce((s, v) => s + v.nodes.length, 0);
          const issues = r.axe
            .map(
              (v) =>
                `<li><span class="imp imp--${v.impact}">${v.impact}</span> <a href="${v.url}">${v.id}</a> Ã—${v.nodes.length}<ul>${v.nodes
                  .slice(0, 6)
                  .map((n) => `<li class="mono sub">${esc(n.target)}${n.detail ? ` â€” ${esc(n.detail)}` : ''}</li>`)
                  .join('')}</ul></li>`,
            )
            .join('');
          return `<div class="col"><div class="col__head">${r.theme} <span class="badge ${nodes ? 'badge--bad' : 'badge--ok'}">axe ${nodes ? `${r.axe.length} rules / ${nodes}` : 'clean'}</span></div>
            <a href="${r.file}" target="_blank"><img loading="lazy" src="${r.file}" alt="${esc(r.shot.title)}, ${r.theme}"></a>
            ${r.errors.length ? `<div class="err">${r.errors.map(esc).join('<br>')}</div>` : ''}
            ${issues ? `<ul class="issues">${issues}</ul>` : ''}</div>`;
        })
        .join('');
      const hidden = light.focus?.filter((f) => !f.visible).length ?? 0;
      const focus = light.focus
        ? `<details><summary>Tab order: ${light.focus.length} stops${hidden ? `, <b class="bad-t">${hidden} without a visible focus style</b>` : ''}</summary><ol class="focus">${light.focus
            .map(
              (f) =>
                `<li class="${f.visible ? '' : 'bad-t'}">${esc(f.label)}${f.visible ? '' : ' â€” no visible focus'}</li>`,
            )
            .join('')}</ol></details>`
        : '';
      const tree = light.tree
        ? `<details><summary>What a screen reader gets (accessibility tree)</summary><pre>${esc(light.tree)}</pre></details>`
        : '';
      return `<section id="${name}"><h2>${esc(light.shot.title)} <span class="sub mono">${name}</span></h2><div class="cols">${cols}</div>${focus}${tree}</section>`;
    })
    .join('');

  const toc = names.map((n) => `<a href="#${n}">${n}</a>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Projectory: screen states</title><style>
  body{font:14px/1.45 'Segoe UI',system-ui,sans-serif;margin:0;background:#f4f4f1;color:#1c1c1a}
  header{padding:24px 32px;background:#fff;border-bottom:1px solid #e3e3dd}
  h1{margin:0 0 4px;font-size:22px} h2{font-size:16px;margin:0 0 12px}
  main{padding:24px 32px;max-width:2700px} section{background:#fff;border:1px solid #e3e3dd;border-radius:10px;padding:18px;margin:0 0 24px}
  .toc{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.toc a{font:12px monospace;padding:2px 8px;background:#efefeb;border-radius:6px;color:inherit;text-decoration:none}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}.col img{width:100%;border:1px solid #ddd;border-radius:6px;display:block}
  .col__head{font-weight:600;margin-bottom:6px;text-transform:capitalize}
  .badge{font-size:11px;font-weight:600;padding:1px 7px;border-radius:999px;margin-left:6px;text-transform:none}.badge--ok{background:#dff3e6;color:#16613a}.badge--bad{background:#fde3e3;color:#9b1c1c}
  .imp{font-size:11px;font-weight:600;padding:0 6px;border-radius:4px}.imp--critical{background:#7f1d1d;color:#fff}.imp--serious{background:#dc2626;color:#fff}.imp--moderate{background:#f59e0b;color:#000}.imp--minor{background:#d4d4d0}
  .issues{padding-left:18px;font-size:13px}.issues ul{padding-left:16px}.sub{color:#6b6b64;font-size:12px}.mono{font-family:Consolas,monospace}
  .err{background:#fff4e5;border:1px solid #f5c26b;padding:6px 8px;border-radius:6px;font:12px monospace;margin-top:8px}
  table{border-collapse:collapse;width:100%;margin:8px 0 20px;background:#fff}td,th{border-bottom:1px solid #eee;padding:6px 8px;text-align:left;vertical-align:top}
  .ok{color:#16613a}.bad{color:#b91c1c;font-weight:600}.bad-t{color:#b91c1c}.sw{display:inline-block;padding:1px 6px;border:1px solid #ccc;border-radius:4px;font-weight:600}
  details{margin-top:10px}pre{font-size:12px;background:#f7f7f4;padding:10px;border-radius:6px;max-height:420px;overflow:auto}.focus{columns:2;font-size:13px}
  </style></head><body><header><h1>Projectory: every screen state, light and dark</h1>
  <div class="sub">${names.length} states Ã— 2 themes Â· generated ${new Date().toLocaleString('en')} Â· axe-core tags: WCAG 2.2 A/AA + best practices Â· fake data from scripts/gallery/mock-bridge.ts</div>
  <div class="toc">${toc}</div></header><main>
  <section><h2>Accessibility summary (axe, all screens)</h2>${ruleRows ? `<table><tr><th>Impact</th><th>Rule</th><th>Nodes</th><th>Where</th></tr>${ruleRows}</table>` : '<p class="ok">No axe violations.</p>'}
  <h2>Token contrast (computed from tokens.css)</h2><div class="sub">axe checks only text it can see. Status dots, borders and other non-text UI need 3:1 (WCAG 1.4.11); that is checked here.</div>
  <table><tr><th>Foreground</th><th>Background</th><th>Needs</th><th>Light</th><th>Dark</th></tr>${tokenRows}</table></section>
  ${sections}</main></body></html>`;
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});

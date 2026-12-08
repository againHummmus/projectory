// Microsoft Store screenshots: the real renderer on showcase data, framed with the website's theses.
//
//   npx tsx scripts/store/run.mts          -> .store/*.png (3840×2160)
//   npx tsx scripts/store/run.mts raw      -> only the raw app captures (.store/raw/)
//
// Phase 1 runs the renderer against the gallery's fake bridge plus scripts/store/store-data.ts and captures
// app screens at 2x. Phase 2 lays each capture out on a 1920×1080 slide (slides.ts) and renders it at 2x.
import react from '@vitejs/plugin-react';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import { SLIDES, slideHtml } from './slides.mts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const outDir = path.join(repo, '.store');
const rawDir = path.join(outDir, 'raw');

type Theme = 'light' | 'dark';
interface Capture {
  name: string;
  scenario: string;
  width?: number;
  height?: number;
  steps?: (page: Page) => Promise<void>;
}

const openGlisk = async (p: Page) => {
  await p.locator('[data-project]').first().click();
  await p.locator('.project, .stage').first().waitFor();
  await p.waitForTimeout(400);
};

const CAPTURES: Capture[] = [
  { name: 'list', scenario: 'list', height: 940 },
  { name: 'card', scenario: 'card-full', height: 1000, steps: openGlisk },
  {
    name: 'git',
    scenario: 'card-full',
    height: 900,
    steps: async (p) => {
      await openGlisk(p);
      await p.locator('.uncommitted').scrollIntoViewIfNeeded();
      await p.evaluate(() => {
        const el = document.querySelector('.uncommitted')!;
        const scroller = [...document.querySelectorAll('*')].find(
          (e) => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible',
        );
        const top = el.getBoundingClientRect().top;
        (scroller ?? document.scrollingElement)!.scrollBy(0, top - 330);
      });
      await p.waitForTimeout(200);
      await p.locator('.uncommitted').click();
    },
  },
  {
    name: 'palette',
    scenario: 'list',
    height: 900,
    steps: async (p) => {
      await p.getByRole('button', { name: /View projects/ }).click();
      await p.waitForTimeout(200);
      await p.keyboard.press('ArrowDown');
    },
  },
  {
    name: 'scan',
    scenario: 'onboarding-results',
    height: 900,
    steps: async (p) => {
      await p.getByRole('button', { name: 'Find projects' }).click();
      await p.locator('.results').waitFor({ timeout: 5000 });
    },
  },
  {
    name: 'settings',
    scenario: 'settings',
    height: 1100,
    steps: (p) => p.getByRole('button', { name: 'Settings', exact: true }).click(),
  },
];

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch({ channel: 'msedge' });
  } catch {
    return chromium.launch();
  }
}

async function captureRaw(browser: Browser) {
  const server = await createServer({
    configFile: false,
    root: here,
    plugins: [react()],
    logLevel: 'error',
    server: { port: 5198, strictPort: false, fs: { allow: [repo] } },
  });
  await server.listen();
  const base = server.resolvedUrls!.local[0];
  mkdirSync(rawDir, { recursive: true });
  for (const c of CAPTURES) {
    for (const theme of ['light', 'dark'] as Theme[]) {
      const context = await browser.newContext({
        viewport: { width: c.width ?? 1440, height: c.height ?? 900 },
        deviceScaleFactor: 2,
      });
      const page = await context.newPage();
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      page.on('pageerror', (e) => process.stdout.write(`  ${c.name}: ${e.message}\n`));
      await page.goto(`${base}?scenario=${c.scenario}`);
      await page.locator('#root > *').first().waitFor();
      await page.waitForTimeout(500);
      await c.steps?.(page);
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(rawDir, `${c.name}-${theme}.png`) });
      await context.close();
      process.stdout.write(`raw ${c.name} ${theme}\n`);
    }
  }
  await server.close();
}

async function compose(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const assets = {
    fonts: pathToFileURL(path.join(repo, 'node_modules/@fontsource-variable')).href,
    raw: pathToFileURL(rawDir).href,
    icon: pathToFileURL(path.join(repo, 'build/icon.png')).href,
  };
  for (const [i, slide] of SLIDES.entries()) {
    const file = path.join(outDir, 'html', `${slide.name}.html`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, slideHtml(slide, assets));
    await page.goto(pathToFileURL(file).href);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    const out = path.join(outDir, `${String(i + 1).padStart(2, '0')}-${slide.name}.png`);
    await page.screenshot({ path: out });
    process.stdout.write(`slide ${path.basename(out)}\n`);
  }
  await context.close();
}

async function main() {
  const mode = process.argv[2];
  const browser = await launch();
  if (mode !== 'compose') await captureRaw(browser);
  if (mode !== 'raw') await compose(browser);
  await browser.close();
  process.stdout.write(`\nStore screenshots: ${outDir}\n`);
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});

// Promo video, step 1: real app screens at 3x from the gallery's fake bridge, plus where things are on them.
//   npx tsx scripts/promo/capture.mts   -> .promo/shots/*.png, .promo/shots/layout.json
import react from '@vitejs/plugin-react';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Locator, type Page } from 'playwright';
import { createServer } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const out = path.join(repo, '.promo', 'shots');
mkdirSync(out, { recursive: true });

type Box = { x: number; y: number; width: number; height: number };
const box = async (l: Locator): Promise<Box | null> => (await l.count()) ? l.first().boundingBox() : null;

interface Shot {
  name: string;
  scenario: string;
  theme: 'light' | 'dark';
  height: number;
  steps?: (p: Page) => Promise<void>;
  measure?: (p: Page) => Promise<Record<string, Box | null>>;
}

const openCard = async (p: Page) => {
  await p.locator('[data-project]').first().click();
  await p.locator('.project, .stage').first().waitFor();
  await p.waitForTimeout(400);
  // A promo shows a healthy project: drop the deliberately broken items of the test scenario.
  await p.evaluate(() => document.querySelectorAll('.item-card--error').forEach((el) => el.remove()));
};

const measureList = async (p: Page) => ({
  card: await box(p.locator('[data-project]')),
  icon: await box(p.locator('[data-project] .project-icon')),
});

const measureCard = async (p: Page) => ({
  icon: await box(p.locator('.project-icon')),
  title: await box(p.getByRole('heading', { name: 'Glisk' })),
  links: await box(p.locator('.app-links')),
  tools: await box(p.getByText('Local tools', { exact: true })),
  services: await box(p.getByText('External services', { exact: true })),
  notes: await box(p.getByText('Notes', { exact: true })),
  claude: await box(p.getByText('Visible to Claude', { exact: true })),
  activity: await box(p.getByText('Activity', { exact: true })),
});

const SHOTS: Shot[] = [
  { name: 'list-light', scenario: 'list', theme: 'light', height: 1300, measure: measureList },
  { name: 'card-light', scenario: 'card-full', theme: 'light', height: 1700, steps: openCard, measure: measureCard },
];

const server = await createServer({
  configFile: false,
  root: path.join(repo, 'scripts', 'gallery'),
  plugins: [react()],
  logLevel: 'error',
  server: { port: 5198, strictPort: false, fs: { allow: [repo] } },
});
await server.listen();
const base = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch());
const layout: Record<string, unknown> = {};

for (const s of SHOTS) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: s.height }, deviceScaleFactor: 3 });
  const page = await ctx.newPage();
  await page.emulateMedia({ colorScheme: s.theme, reducedMotion: 'reduce' });
  await page.goto(`${base}?scenario=${s.scenario}`);
  await page.locator('#root > *').first().waitFor();
  await page.waitForTimeout(500);
  await s.steps?.(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, `${s.name}.png`) });
  layout[s.name] = { width: 1280, height: s.height, ...(await s.measure?.(page)) };
  await ctx.close();
  process.stdout.write(`${s.name}\n`);
}
writeFileSync(path.join(out, 'layout.json'), JSON.stringify(layout, null, 2));
await browser.close();
await server.close();

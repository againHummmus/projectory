// Promo video, step 2: renders scripts/promo/index.html frame by frame and encodes it with ffmpeg.
//   node scripts/promo/capture.mts                  real app screens (run once, or after UI changes)
//   node scripts/promo/render.mts                   -> .promo/projectory-promo.mp4 (1080x1920, 30 fps)
//   node scripts/promo/render.mts --stills 1,6,14   -> .promo/stills/*.png, to look at single moments
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const outDir = path.join(repo, '.promo');
const FPS = 30;

const args = process.argv.slice(2);
const stillsArg = args.includes('--stills') ? args[args.indexOf('--stills') + 1] : null;

const server = await createServer({
  configFile: false,
  root: repo,
  logLevel: 'error',
  server: { port: 5197, strictPort: false, fs: { allow: [repo] } },
});
await server.listen();
const base = server.resolvedUrls!.local[0];
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch());
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.error('page:', e.message));
await page.goto(`${base}scripts/promo/index.html`);
const duration = await page.evaluate(() => window.ready);
const frame = page.locator('#frame');

if (stillsArg) {
  mkdirSync(path.join(outDir, 'stills'), { recursive: true });
  for (const t of stillsArg.split(',').map(Number)) {
    await page.evaluate((t) => window.render(t), t);
    await frame.screenshot({ path: path.join(outDir, 'stills', `t${t.toFixed(2)}.png`) });
    process.stdout.write(`still ${t}\n`);
  }
} else {
  const file = path.join(outDir, 'projectory-promo.mp4');
  const ff = spawn(
    'ffmpeg',
    // prettier-ignore
    ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
     '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', String(FPS),
     '-movflags', '+faststart', file],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const total = Math.round(duration * FPS);
  for (let f = 0; f < total; f++) {
    await page.evaluate((t) => window.render(t), f / FPS);
    const png = await frame.screenshot({ type: 'png' });
    if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % FPS === 0) process.stdout.write(`\r${Math.round((f / total) * 100)}%`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  process.stdout.write(`\r${file}\n`);
}

await browser.close();
await server.close();

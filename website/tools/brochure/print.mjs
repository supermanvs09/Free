// Prints a brochure to PDF plus a PNG per sheet (for review). The sheet size comes from the first .page.
//   node tools/brochure/print.mjs <name> [out_dir]   -> <name>.pdf, <name>-1.png ..., <name>-mockup.png (and <name>-fold.png for tri-folds)
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url)); const name = process.argv[2]; const out = process.argv[3] || join(here, 'out'); mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch({ args: ['--allow-file-access-from-files'], executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
const pg = await br.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 2 });
await pg.goto(pathToFileURL(join(here, `${name}.html`)).href); await pg.evaluate(() => document.fonts.ready);
await pg.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {})))); await pg.waitForTimeout(300);
const pages = await pg.$$('.page'); const { width, height } = await pages[0].boundingBox();
for (const [i, p] of pages.entries()) await p.screenshot({ path: join(out, `${name}-${i + 1}.png`) });
await pg.emulateMedia({ media: 'print' });
await pg.pdf({ path: join(out, `${name}.pdf`), width: `${width}px`, height: `${height}px`, printBackground: true });
// a presentation mockup: the front standing, the inside opened; for tri-folds also the fold sequence
const n = await pg.evaluate(() => +document.body.dataset.panels || 3);   // panels per sheet: 3 tri-fold, 2 bi-fold
if (pages.length === 2) {
  const m = await br.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.5 });
  const u = (i) => pathToFileURL(join(out, `${name}-${i}.png`)).href;
  await m.goto(`${pathToFileURL(join(here, 'mockup.html')).href}?n=${n}&a=${encodeURIComponent(u(1))}&b=${encodeURIComponent(u(2))}`);
  await m.waitForSelector('body[data-ready]'); await m.waitForTimeout(300); await m.screenshot({ path: join(out, `${name}-mockup.png`) });
  if (n === 3) {
    await m.setViewportSize({ width: 2000, height: 900 });   // closed, back, cover opened, fully open
    await m.goto(`${pathToFileURL(join(here, 'fold.html')).href}?a=${encodeURIComponent(u(1))}&b=${encodeURIComponent(u(2))}`);
    await m.evaluate(() => document.fonts.ready); await m.waitForTimeout(500); await m.screenshot({ path: join(out, `${name}-fold.png`) });
  }
}
await br.close(); console.log('done', out, pages.length, 'sheets');

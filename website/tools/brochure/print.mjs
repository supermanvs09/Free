// Prints the brochure to an A4 PDF and a PNG per page (for review).
//   node tools/brochure/print.mjs [out_dir]   -> cirm-nhi.pdf, page-1.png ...
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const here = dirname(fileURLToPath(import.meta.url)); const out = process.argv[2] || join(here, 'out'); mkdirSync(out, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch({ args: ['--allow-file-access-from-files'], executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' });
const pg = await br.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
await pg.goto(pathToFileURL(join(here, 'cirm-nhi.html')).href); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(300);
const pages = await pg.$$('.page');
for (const [i, p] of pages.entries()) await p.screenshot({ path: join(out, `page-${i + 1}.png`) });
await pg.emulateMedia({ media: 'print' });
await pg.pdf({ path: join(out, 'cirm-nhi.pdf'), width: '210mm', height: '297mm', printBackground: true, preferCSSPageSize: true });
await br.close(); console.log('done', out, pages.length, 'pages');

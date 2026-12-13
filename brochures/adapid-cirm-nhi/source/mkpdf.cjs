const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const dir = process.argv[2] || __dirname; // folder holding brochure.html
  const br = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
  const pg = await br.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1.5 });
  await pg.goto('file://' + path.join(dir, 'brochure.html')); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(400);
  await pg.pdf({ path: path.join(dir, 'adapID-CIRM-NHI-brochure.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true });
  const pages = await pg.$$('.page');
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(dir, `p${i + 1}.png`) });
  const ov = await pg.evaluate(() => [...document.querySelectorAll('.page')].map((p) => { const r = p.getBoundingClientRect(); return [...p.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); return b.height && b.bottom > r.bottom + 1; }).map((e) => e.className || e.tagName).slice(0, 5); }));
  console.log('overflow per page', JSON.stringify(ov)); await br.close();
})();

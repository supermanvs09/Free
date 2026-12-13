// Builds each version: <v>/template.html + shared/icons.json -> <v>/brochure.html, then a PDF and page previews.
// Usage: node build.cjs [v1-editorial v2-datasheet v3-cobalt]   (needs Playwright with Chromium)
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = __dirname, icons = JSON.parse(fs.readFileSync(path.join(root, 'shared/icons.json'), 'utf8'));
const vers = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(root).filter((d) => /^v\d/.test(d));
(async () => {
  const br = await chromium.launch();
  for (const v of vers) {
    const dir = path.join(root, v);
    const html = fs.readFileSync(path.join(dir, 'template.html'), 'utf8').replace(/\{\{((?:L:)?\w+)\}\}/g, (m, k) => {
      if (!icons[k]) throw new Error(v + ': missing icon ' + k); return icons[k];
    });
    fs.writeFileSync(path.join(dir, 'brochure.html'), html);
    const pg = await br.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
    await pg.goto('file://' + path.join(dir, 'brochure.html'));
    await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(400);
    await pg.pdf({ path: path.join(root, `adapID-brochure-${v}.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true });
    const pages = await pg.$$('.page');
    for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(root, 'preview', `${v}-p${i + 1}.png`) });
    // anything spilling past its page (decorative bleeds are marked data-bleed)
    const issues = await pg.evaluate(() => [...document.querySelectorAll('.page')].map((p) => {
      const r = p.getBoundingClientRect();
      return [...p.querySelectorAll('*')].filter((e) => { const b = e.getBoundingClientRect(); return b.height && (b.bottom > r.bottom + 1 || b.right > r.right + 1) && !e.closest('[data-bleed],svg'); })
        .map((e) => String(e.className)).slice(0, 5);
    }));
    console.log(v, 'pages', pages.length, 'overflow', JSON.stringify(issues));
    await pg.close();
  }
  await br.close();
})();

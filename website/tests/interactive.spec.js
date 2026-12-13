import { test, expect } from '@playwright/test';
import { hydrated } from './helpers.js';

test('home: agentic AI security follows the posture section; the rest is on the Zenstra page', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#products')).toHaveCount(0);
  for (const id of ['ag-find', 'ag-run']) await expect(page.locator(`#${id}`)).toHaveCount(1);
  for (const id of ['ag-govern', 'ag-stop']) await expect(page.locator(`#${id}`)).toHaveCount(0);
  const order = await page.evaluate(() => document.getElementById('aispm').compareDocumentPosition(document.getElementById('ag-find')) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(order).toBeTruthy();
  await page.goto('/agentic-ai/agentic-identity');
  for (const id of ['ag-find', 'ag-govern', 'ag-run', 'ag-stop']) await expect(page.locator(`#${id}`)).toHaveCount(1);
});
test('home: AI-SPM is its name and promise, with no picture', async ({ page }) => {
  await page.goto('/');
  const sec = page.locator('#aispm');
  await expect(sec.locator('.gx')).toHaveCount(0);
  await expect(sec.locator('canvas, img')).toHaveCount(0);
});

test('reduced motion still shows the Claude scene at its finished frame', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await hydrated(page);
  await expect(page.locator('.cl-toast')).toContainText('Blocked This prompt contains credentials, API keys and tokens.');
  await expect(page.locator('.cl-note')).toContainText('Not sent · decision recorded by Zenstra AI');
});

test('zenstra: one comparison (Why it is different), and the stack names are readable', async ({ page }) => {
  await page.goto('/agentic-ai/agentic-identity');
  await expect(page.locator('#chg-h')).toHaveCount(0);
  await expect(page.locator('#cmp-h')).toHaveCount(1);
  const chip = page.locator('li', { hasText: 'Copilot Studio' }).filter({ has: page.locator('img, svg, span') }).last();
  // legible: text against the first opaque background behind it, WCAG AA (4.5:1)
  const ratio = await chip.evaluate((el) => {
    const rgb = (c) => c.match(/[\d.]+/g).map(Number);
    const lum = ([r, g, b]) => [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    let n = el, bg = null;
    while (n && !bg) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length < 4 || c[3] > 0.9) bg = c; n = n.parentElement; }
    const a = lum(rgb(getComputedStyle(el).color)), b = lum(bg || [255, 255, 255]);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
});

test('a product hero offers the demo and a second action that takes the reader into the page', async ({ page }) => {
  await page.goto('/adapid-ai/nhi-security');
  await hydrated(page);
  await expect(page.locator('.e-hero').getByRole('link', { name: 'Book a demo' })).toHaveCount(1);
  await page.locator('.e-hero').getByRole('link', { name: 'See granted versus used' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
});

test('home: the hero leads with discovery and offers a demo and agentic AI security', async ({ page }) => {
  await page.goto('/');
  const hero = page.locator('section[aria-labelledby="hero-h"]');
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Discover every human, machine and AI agent identity.');
  await expect(hero.getByRole('link', { name: 'Book a demo' })).toHaveAttribute('href', '/request-demo');
  await expect(hero.getByRole('link', { name: 'Try agentic AI security' })).toHaveAttribute('href', '#agentic-ai');
  await expect(hero.getByRole('link', { name: /product tour/i })).toHaveCount(0);
  // no stills from the brand film anywhere on the page
  expect(await page.locator('img[src*="/img/film/"]').count()).toBe(0);
  await expect(page.locator('#aispm')).toContainText('Continuous AI Security Posture Management');
});

test('home: "Try agentic AI security" brings the agentic AI security section into view', async ({ page }) => {
  await page.goto('/');
  await hydrated(page);
  await page.locator('section[aria-labelledby="hero-h"]').getByRole('link', { name: 'Try agentic AI security' }).click();
  await expect(page.locator('#agentic-ai')).toBeInViewport({ timeout: 5000 });
  await expect(page.locator('#agentic-ai')).toBeFocused();
});

test('home: products, certifications and research each lead somewhere real', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('section[aria-labelledby="ind-h"]')).toHaveCount(0);
  const prod = page.locator('section[aria-labelledby="pk-h"]');
  for (const to of ['/adapid-ai', '/agentic-ai/agentic-identity', '/dpdpa-compliance']) await expect(prod.locator(`a[href="${to}"]`)).toHaveCount(1);
  const certs = page.locator('section[aria-labelledby="num-h"]');
  await expect(certs.locator('.ce-grid li')).toHaveCount(4);
  // the certifications section is certifications only
  await expect(certs.locator('img')).toHaveCount(0);
  await expect(certs).not.toContainText('Patent');
  const res = page.locator('section[aria-labelledby="res-h"]');
  // every post, in a row moved with two arrows
  expect(await res.locator('a[href^="/blogs/"]').count()).toBeGreaterThanOrEqual(6);
  await expect(res.getByRole('button', { name: 'Next posts' })).toBeVisible();
  await expect(res.getByRole('link', { name: /All research/ })).toHaveAttribute('href', '/blogs');
});

test('home: the hero is one sentence and two actions, in the middle of the first screen', async ({ page }) => {
  await page.goto('/');
  await hydrated(page);
  const hero = page.locator('section[aria-labelledby="hero-h"]');
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('Discover every human, machine and AI agent identity.');
  await expect(hero.getByRole('link', { name: 'Book a demo' })).toBeVisible();
  await expect(hero.locator('.rd-node, .rd')).toHaveCount(0);
  const [mid, vh] = await hero.getByRole('heading', { level: 1 }).evaluate((h) => { const r = h.getBoundingClientRect(); return [r.top + r.height / 2, innerHeight]; });
  expect(mid).toBeGreaterThan(vh * 0.3);
  expect(mid).toBeLessThan(vh * 0.6);
});

test('home: the AI-SPM section leads with its name, then the promise', async ({ page }) => {
  await page.goto('/');
  const sec = page.locator('#aispm');
  await expect(sec.getByRole('heading', { level: 2 })).toHaveText('Continuous AI Security Posture Management');
  await expect(sec.locator('.ai-sub')).toHaveText('Secure every identity, verify every intent.');
  // the promise moved up, under the hero headline
  await expect(page.locator('section[aria-labelledby="hero-h"] .rd-sub2')).toHaveText('Securing your Identities and Digital Ecosystem from AI\u2011driven threats.');
  for (const id of ['sp-ov', 'sp-graph', 'sp-nhi', 'sp-sig']) await expect(page.locator(`#${id}`)).toHaveCount(1);
});

test('the home page shows the customers who rely on us, right under the hero', async ({ page }) => {
  await page.goto('/');
  const logos = page.locator('.dx-proof .dx-logos img[alt]:not([alt=""])');
  expect(await logos.count()).toBeGreaterThanOrEqual(10);
});

test('product pictures keep their smallest text readable, phone or desktop', async ({ page }) => {
  for (const path of ['/adapid-ai', '/ad-security', '/dpdpa-compliance']) {
    await page.goto(path);
    await hydrated(page);
    const smallest = await page.evaluate(() => {
      let min = 99;
      for (const v of document.querySelectorAll('.vz')) for (const e of v.querySelectorAll('*')) {
        if (!e.getBoundingClientRect().width || ![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim().length > 1)) continue;
        min = Math.min(min, parseFloat(getComputedStyle(e).fontSize));
      }
      return min;
    });
    expect(smallest, path).toBeGreaterThanOrEqual(9.5);
  }
});

test('on a phone the attack path reads as a chain, one step under the other', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout');
  await page.goto('/ad-security');
  await hydrated(page);
  const bench = page.locator('figure:has([role=tablist])').first();
  await bench.scrollIntoViewIfNeeded();
  await bench.getByRole('tab', { name: 'Attack paths' }).click();
  const chain = bench.locator('.wb-chain');
  await expect(chain).toBeVisible();
  for (const n of ['j.mehta', 'WKS-0412', 'svc-sql', 'Server Admins', 'Domain Admins']) await expect(chain.getByText(n, { exact: true })).toBeVisible();
  await bench.getByRole('tab', { name: 'Remediation' }).click();
  await expect(bench.getByText('Remediated, and checked again')).toBeVisible({ timeout: 8000 });
});


test('home ends with the latest research, and the platform is one scroll away', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#orbit')).toHaveCount(0);
  await page.locator('#aispm-h').scrollIntoViewIfNeeded();
  await expect(page.locator('#aispm-h')).toBeInViewport({ timeout: 5000 });
  // the latest three posts close the page (docs/reference/home-ia.md); blogs stay in the menu too
  await expect(page.locator('#res-h')).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Blogs' })).toHaveAttribute('href', '/blogs');
});

test('home: the AI-SPM band plays its overview in the film dialog, with captions', async ({ page }) => {
  await page.goto('/');
  await hydrated(page);
  // the card's preview loops silently, with its own pause control
  const card = page.locator('.ft');
  expect(await card.locator('video').evaluate((v) => v.muted && v.loop)).toBe(true);
  await expect(card.getByRole('button', { name: /Pause the preview|Play the preview/ })).toBeVisible();
  await page.getByRole('button', { name: /Watch the AI-SPM overview film, 2:55/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Deep Algorithms AI-SPM overview' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('video')).toHaveAttribute('src', '/video/ai-spm-overview.mp4');
  await expect(dialog.locator('track')).toHaveAttribute('src', '/video/ai-spm-overview.vtt');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('Back returns to the place on the page the reader left from', async ({ page, isMobile }) => {
  test.skip(isMobile, 'one viewport is enough');
  await page.goto('/');
  await hydrated(page);
  await page.locator('#who-h').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await page.locator('.who-card').first().click();
  await page.waitForURL('**/solutions/bfsi');
  await expect(page.locator('h1')).toContainText('Every login'); // the page arrives a moment after its URL
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(10); // a new page opens at the top
  await page.goBack();
  await expect(page.locator('#who-h')).toBeInViewport({ timeout: 5000 }); // and Back lands on the cards again
});

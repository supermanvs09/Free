import { test, expect } from '@playwright/test';
import { hydrated } from './helpers.js';

test('product menu: the four platforms, the four adapID products and the tools they work with', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop menu');
  await page.goto('/');
  await page.getByRole('button', { name: 'Products' }).click();
  const mega = page.locator('#mega');
  await expect(mega).toBeVisible();
  // the only images are the three product-line logos; the brand marks are drawn inline
  const logos = mega.locator('img');
  await expect(logos).toHaveCount(3);
  for (const src of await logos.evaluateAll((els) => els.map((e) => e.getAttribute('src')))) expect(src).toMatch(/^\/brand\/products\/(zenstra|adapid|icms)\.webp$/);
  for (const name of ['Zenstra AI', 'ICMS Compliance Suite', 'Continuous Identity Risk Management', 'NHI Security for AWS', 'Identity Fraud Prevention', 'Active Directory Security']) await expect(mega.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(mega.getByText('Works with')).toBeVisible();
  await expect(mega.getByRole('img', { name: 'AWS' })).toBeVisible();
  // pointing at a product shows what that product works with, and its capabilities
  await mega.getByRole('link', { name: /Zenstra AI/ }).first().hover();
  await expect(mega.getByText('Capabilities')).toBeVisible();
  await expect(mega.getByText('Runtime enforcement')).toBeVisible();
  await expect(mega.getByText('Each tool call checked before it runs')).toBeVisible(); // every item has its one line
  await page.keyboard.press('Escape');
  await expect(mega).toBeHidden();
});

test('only Products and Solutions open a menu, with no arrows; the rest are plain links', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop menu');
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Primary' });
  await expect(nav.getByRole('button')).toHaveCount(2);
  await expect(nav.locator('svg')).toHaveCount(0);
  await nav.getByRole('button', { name: 'Solutions' }).hover();
  await expect(page.locator('#mega')).toBeVisible();
  await expect(page.locator('#mega img')).toHaveCount(0);
  for (const [name, href] of [['Why Deep Algorithms', '/why-deep-algorithms'], ['Blogs', '/blogs']]) await expect(nav.getByRole('link', { name })).toHaveAttribute('href', href);
});

test('the phone menu opens from the header, navigates and closes', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone menu');
  await page.goto('/');
  await hydrated(page);
  await page.getByRole('banner').getByRole('button', { name: 'Open menu' }).click();
  const menu = page.locator('#mobile-menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('button', { name: 'Products' }).click();
  await menu.getByRole('link', { name: 'NHI Security for AWS' }).click();
  await expect(page).toHaveURL(/nhi-security/);
  await expect(menu).toBeHidden();
});

test('blog topics in the menu land on a filtered list', async ({ page }) => {
  await page.goto('/blogs?topic=threat-intelligence');
  await expect(page.getByRole('heading', { name: '2 results' })).toBeVisible();
  await page.getByLabel('Search the blogs').fill('mule');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('heading', { name: 'All blogs' })).toBeVisible();
});

test('the old company and Why addresses lead to Why Deep Algorithms', async ({ page }) => {
  for (const old of ['/about-us', '/platform']) {
    await page.goto(old);
    await expect(page).toHaveURL(/\/why-deep-algorithms$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The defence has to be as intelligent as the attack.');
  }
});

test('the main navigation ends with Why Deep Algorithms', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop navigation');
  await page.goto('/');
  const items = page.locator('header nav[aria-label] > ul > li, header nav > ul > li').filter({ hasText: /\S/ });
  const labels = (await items.allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  expect(labels.at(-1)).toBe('Why Deep Algorithms');
});

test('the region menu works as on okta.com: a region on the button, the others in a panel', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop header');
  await page.goto('/');
  await hydrated(page);
  const btn = page.getByRole('banner').getByRole('button', { name: /Region and language: India \(EN\)/ });
  await expect(btn).toBeVisible();
  await btn.click();
  const panel = page.getByRole('list', { name: 'Choose your region' });
  const items = panel.getByRole('button');
  await expect(items).toHaveCount(14);
  for (const n of ['Australia', 'Brazil', 'Canada (EN)', 'France', 'Germany', 'Japan', 'Korea', 'Mexico', 'Netherlands', 'Singapore', 'Spain', 'Sweden', 'United Kingdom', 'United States']) await expect(items.filter({ hasText: n })).toHaveCount(1);
  await expect(items.filter({ hasText: 'India' })).toHaveCount(0);
  // an English-speaking region changes the label without reloading
  await items.filter({ hasText: 'United Kingdom' }).click();
  await expect(page.getByRole('banner').getByRole('button', { name: /United Kingdom \(EN\)/ })).toBeVisible();
  // another language switches translation on and reloads
  await page.getByRole('banner').getByRole('button', { name: /Region and language/ }).click();
  await Promise.all([page.waitForEvent('load'), page.getByRole('list', { name: 'Choose your region' }).getByRole('button', { name: 'France' }).click()]);
  expect(await page.evaluate(() => document.cookie)).toContain('googtrans=/en/fr');
  await page.context().clearCookies();
});

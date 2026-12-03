// Table service: your bill (tip, card, split), Wi-Fi, a game while waiting, calling a waiter,
// and staff seeing it on the floor map and collecting the card payment at the table.
import { expect, test } from '@playwright/test'
import { BACKEND, KITCHEN, showStage, signIn, staffPage, uniquePhone } from './helpers'

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => sessionStorage.setItem('neelaryan-intro-seen', '1'))
})

test('guest tips, pays by card, plays while waiting and calls a waiter; staff see it on the floor and collect at the table', async ({ page, browser }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/t/T10')
  await page.getByRole('button', { name: 'Add Iced Latte', exact: true }).click()
  await page.getByRole('button', { name: /View cart/ }).click()
  await page.getByLabel('Name').fill('Bill Guest')
  await page.getByLabel('Mobile number').fill(uniquePhone())
  await page.getByText('Card', { exact: true }).click()
  await page.getByRole('button', { name: /Place order · ₹109/ }).click()
  await expect(page.getByText('Order received')).toBeVisible()
  const code = (await page.getByText(/^NL-\d+$/).first().textContent())!.trim()

  // Your bill: 10% tip on ₹109 is ₹11, so ₹120 by card, split two ways.
  const bill = page.getByRole('region', { name: 'Your bill' })
  await bill.getByRole('radio', { name: /^10%/ }).click()
  await expect(page.getByText('Bill updated').first()).toBeVisible()
  await expect(bill.getByText('Pay ₹120 by card — staff will bring the card machine to Table T10.')).toBeVisible()
  await bill.getByRole('button', { name: 'More people' }).click()
  await expect(bill.getByText('2 people · ₹60 each')).toBeVisible()
  if (BACKEND === 'demo') await expect(page.getByText('crave-the-goodness')).toBeVisible()

  // Waiting? Play — one spin per order.
  await page.getByRole('button', { name: /Spin & Win/ }).click()
  await page.getByRole('button', { name: 'Spin', exact: true }).click()
  await expect(page.getByText('You’ve already spun for this order.')).toBeVisible({ timeout: 8000 })

  // Need something? Call a waiter.
  await page.getByRole('button', { name: 'Call a waiter' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /Water/ }).click()
  await expect(page.getByText('Staff notified — coming to Table T10')).toBeVisible()

  const staff = await staffPage(browser, page)
  await signIn(staff, KITCHEN)
  await staff.goto('/staff/floor')
  const alert = staff.getByRole('alert').filter({ hasText: 'T10 · Water' })
  await expect(alert).toBeVisible({ timeout: 25_000 })
  await expect(staff.getByRole('button', { name: 'Table T10: Needs help' })).toBeVisible()
  await alert.getByRole('button', { name: 'Done' }).click()
  await expect(alert).toHaveCount(0)
  await expect(staff.getByRole('button', { name: 'Table T10: Ordered' })).toBeVisible()

  await staff.goto('/staff')
  const card = staff.getByRole('article', { name: new RegExp(`${code} for Bill Guest`) })
  await showStage(staff, 'New')
  await card.getByRole('button', { name: 'Start preparing' }).click()
  await showStage(staff, 'Preparing')
  await card.getByRole('button', { name: 'Mark ready' }).click()
  await showStage(staff, 'Ready')
  await expect(card.getByText('incl. ₹11 tip')).toBeVisible()
  await card.getByRole('button', { name: /Card · Collect ₹120 & serve/ }).click()
  await staff.getByRole('dialog').getByRole('button', { name: /Collected ₹120/ }).click()
  await expect(card).toHaveCount(0)

  await expect(page.getByText('Paid by card. Thank you!')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: 'How was it?' })).toBeVisible()
  expect(errors).toEqual([])
})

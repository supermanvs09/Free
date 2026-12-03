// Staff → Website: the admin edits the public website's details and offers;
// staff can't open the editor.
import { expect, test } from '@playwright/test'
import { KITCHEN, OWNER, signIn } from './helpers'

test('admin edits the website, sees mistakes explained, saves, and the change is logged', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await signIn(page, OWNER)
  await page.goto('/staff/website')
  await expect(page.getByRole('heading', { name: 'Website', exact: true })).toBeVisible()

  await page.getByLabel('Phone (shows a call link)').fill('+91 98765 43210')
  await page.getByLabel('Saturday closes at').fill('23:45')

  await page.getByText('Offers slider', { exact: true }).click()
  const offer = page.locator('details').filter({ hasText: 'Offers slider' }).locator('ol > li').first()
  await offer.getByLabel('Title').fill('Sunrise')
  await expect(offer.getByText('1. Sunrise Ritual')).toBeVisible()

  // A required field left empty: Save explains what to fix and saves nothing.
  await offer.getByLabel('Details').fill('')
  await page.getByRole('button', { name: 'Save website' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Offers slider, offer 1: fill in “Details”.' })).toBeVisible()
  await offer.getByLabel('Details').fill('Any hot brew with an omelette — save 15% before ten.')
  await page.getByRole('button', { name: 'Save website' }).click()
  await expect(page.getByText('Website updated').first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Unsaved changes' })).toHaveCount(0)

  await page.reload()
  await expect(page.getByLabel('Phone (shows a call link)')).toHaveValue('+91 98765 43210')

  // "Go back to the original" undoes a section.
  await page.getByRole('button', { name: 'Go back to the original café details & opening hours' }).click()
  await expect(page.getByLabel('Phone (shows a call link)')).toHaveValue('')
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect(page.getByLabel('Phone (shows a call link)')).toHaveValue('+91 98765 43210')

  await page.goto('/staff/audit')
  await expect(page.getByText('updated the website').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('staff cannot open the website editor', async ({ page }) => {
  await signIn(page, KITCHEN)
  await page.goto('/staff/website')
  await expect(page).toHaveURL(/\/staff$/)
  await expect(page.getByRole('link', { name: 'Website' })).toHaveCount(0)
})

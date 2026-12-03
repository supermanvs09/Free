// Component tests that drive real screens on top of the in-browser demo backend.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.stubEnv('VITE_DEMO_MODE', 'true')

async function renderApp(path: string) {
  const { AppRoutes, Providers } = await import('../App')
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[path]}>
      <Providers>
        <AppRoutes />
      </Providers>
    </MemoryRouter>,
  )
  return user
}

describe('guest menu', () => {
  it('shows the menu with categories, search and sold-out items', async () => {
    const user = await renderApp('/')
    await screen.findByRole('heading', { name: /order from your seat/i })
    expect(screen.getByRole('heading', { name: /Hot Brews/ })).toBeInTheDocument()
    expect(screen.getAllByText('Sold out').length).toBeGreaterThan(0)

    await user.type(screen.getByRole('searchbox', { name: /search the menu/i }), 'oreo')
    expect(screen.queryByRole('heading', { name: /Hot Brews/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Oreo.*View details/ }).length).toBe(3)

    await user.clear(screen.getByRole('searchbox', { name: /search the menu/i }))
    await user.type(screen.getByRole('searchbox', { name: /search the menu/i }), 'pasta')
    expect(screen.getByText(/Nothing matches/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /show the full menu/i }))
    await user.click(screen.getByRole('button', { name: 'Snacks & Chaat' }))
    expect(screen.getByRole('button', { name: 'Snacks & Chaat' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('heading', { name: /Hot Brews/ })).not.toBeInTheDocument()
  })

  it('customises an item and keeps a correct cart total', async () => {
    const user = await renderApp('/t/T12')
    await screen.findByText('Table T12 · We’ll bring it to you')
    await user.click(screen.getByRole('button', { name: /Paneer Sandwich, ₹109/ }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByLabelText(/Extra Cheese/))
    await user.click(within(dialog).getByRole('button', { name: /Increase/ }))
    expect(within(dialog).getByRole('button', { name: /Add to cart · ₹268/ })).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /Add to cart/ }))
    await user.click(screen.getByRole('button', { name: 'Add Ginger Tea' }))
    expect(await screen.findByText('₹288')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Increase Ginger Tea' }))
    expect(screen.getByText('₹308')).toBeInTheDocument()
  })
})

describe('checkout', () => {
  async function cartWithChai() {
    const user = await renderApp('/')
    await screen.findByRole('heading', { name: /order from your seat/i })
    await user.click(screen.getByRole('button', { name: 'Add Ginger Tea' }))
    await user.click(screen.getByRole('button', { name: /View cart/ }))
    await screen.findByRole('heading', { name: 'Your details' })
    return user
  }

  it('validates name, phone and payment method before ordering', async () => {
    const user = await cartWithChai()
    await user.click(screen.getByRole('button', { name: /Place order · ₹20/ }))
    expect(screen.getByText(/Please enter your name/)).toBeInTheDocument()
    expect(screen.getByText(/Please enter your mobile number/)).toBeInTheDocument()
    expect(screen.getByText(/Choose how you’ll pay/)).toBeInTheDocument()
    await user.type(screen.getByLabelText('Mobile number'), '12345')
    await user.type(screen.getByLabelText('Name'), 'Nikitha')
    expect(screen.queryByText(/Please enter your name/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Place order/ }))
    expect(screen.getByText(/valid 10-digit/)).toBeInTheDocument()
  })

  it('places a cash order and shows the tracking page', async () => {
    const user = await cartWithChai()
    await user.type(screen.getByLabelText('Name'), 'Nikitha')
    await user.type(screen.getByLabelText('Mobile number'), '9876543210')
    await user.click(screen.getByLabelText(/^Cash/))
    await user.click(screen.getByRole('button', { name: /Place order · ₹20/ }))
    expect(await screen.findByText('Order received', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.getByText(/in cash at the counter when you collect/)).toHaveTextContent('Pay ₹20 in cash at the counter')
    expect(JSON.parse(localStorage.getItem('neelaryan-cart-v1')!)).toEqual([])
    expect(JSON.parse(localStorage.getItem('neelaryan-my-orders-v1')!)).toHaveLength(1)
  })

  it('blocks ordering while the café is closed', async () => {
    const { backend } = await import('../backend')
    await backend.signIn('admin@demo.neelaryan', 'demo-admin')
    await backend.updateSettings({ is_open: false })
    await backend.signOut()
    const user = await renderApp('/')
    await screen.findByText(/We’re closed right now/)
    expect(screen.getByRole('button', { name: 'Add Ginger Tea' })).toBeDisabled()
    void user
  })
})

describe('staff access', () => {
  it('redirects to login and rejects wrong passwords', async () => {
    const user = await renderApp('/staff/reports')
    await screen.findByRole('heading', { name: 'Admin sign in' })
    await user.click(screen.getByRole('tab', { name: 'Staff login' }))
    await screen.findByRole('heading', { name: 'Staff sign in' })
    await user.type(screen.getByLabelText('Username or email'), 'staff@demo.neelaryan')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText(/incorrect/)).toBeInTheDocument()
  })

  it('kitchen staff cannot open owner pages', async () => {
    const { backend } = await import('../backend')
    await backend.signIn('staff@demo.neelaryan', 'demo-staff')
    await renderApp('/staff/settings')
    await screen.findByRole('heading', { name: 'Orders' })
    expect(screen.queryByRole('link', { name: /Settings/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Reports/ })).not.toBeInTheDocument()
    await backend.signOut()
  })

  it('owner sees reconciled reports', async () => {
    const { backend } = await import('../backend')
    await backend.signIn('admin@demo.neelaryan', 'demo-admin')
    await renderApp('/staff/reports')
    await screen.findByRole('heading', { name: 'Where the money is' })
    await waitFor(() => expect(screen.getByText(/Cash \+ UPI \+ card collected/)).toBeInTheDocument())
    await backend.signOut()
  })
})

describe('table service (demo backend)', () => {
  it('lets a guest add a tip and switch to card until staff mark it paid', async () => {
    const { backend } = await import('../backend')
    const catalog = (await import('../data/catalog.json')).default
    const latte = catalog.items.find((i) => i.name === 'Iced Latte')!
    const token = 'a'.repeat(64)
    const order = await backend.placeOrder({
      client_request_id: crypto.randomUUID(), access_token: token, customer_name: 'Riya', customer_phone: '9876543210',
      payment_method: 'cash', table_label: 'T5', items: [{ menu_item_id: latte.id, quantity: 1, addon_ids: [], note: null }],
    })
    expect(order.tip).toBe(0)
    const billed = await backend.updateMyBill(order.id, token, 'card', 11)
    expect(billed).toMatchObject({ payment_method: 'card', tip: 11, total: 109 })
    await expect(backend.updateMyBill(order.id, token, 'card', 500)).rejects.toThrow()

    await backend.signIn('staff@demo.neelaryan', 'demo-staff')
    await backend.setPayment(order.id, true)
    await backend.signOut()
    await expect(backend.updateMyBill(order.id, token, 'cash', 0)).rejects.toMatchObject({ code: 'payment_locked' })
  })
})

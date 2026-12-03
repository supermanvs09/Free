// Website content (Staff → Website): anyone can read it (the public website
// does, with the anon key); only an admin can change it; saves are audited.
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { admin, anonClient, staffClient } from './helpers'

let anon: SupabaseClient
let owner: SupabaseClient
let kitchen: SupabaseClient
let intruder: SupabaseClient
let original: unknown

beforeAll(async () => {
  anon = anonClient()
  owner = await staffClient('owner', 'site-owner')
  kitchen = await staffClient('kitchen', 'site-kitchen')
  intruder = await staffClient(null, 'site-intruder')
  original = (await admin.from('site_content').select('content').eq('id', true).single()).data!.content
})

afterAll(async () => {
  await admin.from('site_content').update({ content: original }).eq('id', true)
})

describe('website content', () => {
  it('is readable by anyone, including the public website', async () => {
    const res = await anon.from('site_content').select('content, updated_at').eq('id', true).single()
    expect(res.error).toBeNull()
    expect(typeof res.data!.content).toBe('object')
  })

  it('cannot be changed by visitors, staff, or signed-in strangers', async () => {
    for (const client of [anon, kitchen, intruder]) {
      const res = await client.from('site_content').update({ content: { ticker: ['hacked'] } }).eq('id', true).select('content')
      // RLS hides the row from the update: nothing changes.
      expect(res.data ?? []).toEqual([])
    }
    const now = await admin.from('site_content').select('content').eq('id', true).single()
    expect(JSON.stringify(now.data!.content)).not.toContain('hacked')
  })

  it('cannot be inserted or deleted by anyone but the server', async () => {
    const ins = await owner.from('site_content').insert({ id: true, content: {} })
    expect(ins.error).not.toBeNull()
    const del = await owner.from('site_content').delete().eq('id', true).select('id')
    expect(del.data ?? []).toEqual([])
    expect((await admin.from('site_content').select('id')).data).toHaveLength(1)
  })

  it('is saved by an admin, and the save is in the activity log', async () => {
    const content = { brand: { phone: '+91 98765 43210' }, ticker: ['Fresh brews from 7 AM', 'Website test'] }
    const res = await owner.from('site_content').update({ content }).eq('id', true).select('content, updated_at').single()
    expect(res.error).toBeNull()
    expect(res.data!.content).toEqual(content)

    const log = await admin.from('audit_log').select('action, entity, changes').eq('entity', 'website').order('id', { ascending: false }).limit(1).single()
    expect(log.data!.action).toBe('website.updated')
    expect(log.data!.changes['brand.phone']).toEqual([null, '+91 98765 43210'])
    expect(log.data!.changes.ticker[1]).toBe('2 entries')
  })

  it('rejects content that is not an object or is too large', async () => {
    const notObject = await owner.from('site_content').update({ content: ['x'] }).eq('id', true)
    expect(notObject.error).not.toBeNull()
    const huge = await owner.from('site_content').update({ content: { ticker: ['x'.repeat(120_000)] } }).eq('id', true)
    expect(huge.error).not.toBeNull()
  })

  it('only lets an admin upload website photos', async () => {
    const png = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], { type: 'image/png' })
    const path = `site/test-${Date.now()}.png`
    const byKitchen = await kitchen.storage.from('menu-images').upload(path, png, { contentType: 'image/png' })
    expect(byKitchen.error).not.toBeNull()
    const byOwner = await owner.storage.from('menu-images').upload(path, png, { contentType: 'image/png' })
    expect(byOwner.error).toBeNull()
    const pub = await fetch(owner.storage.from('menu-images').getPublicUrl(path).data.publicUrl)
    expect(pub.status).toBe(200)
    await owner.storage.from('menu-images').remove([path])
  })
})

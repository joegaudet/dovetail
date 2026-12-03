import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installFakeIndexedDB } from '@dovetail-ts/test-support'
import { settle, world } from './world.ts'

describe('NotificationInbox', () => {
  let uninstall = () => {}
  let w: ReturnType<typeof world>
  beforeEach(() => {
    uninstall = installFakeIndexedDB()
    w = world()
  })
  afterEach(() => {
    for (const tab of w.tabs) tab.stop()
    uninstall()
  })

  it('loads the first page and the unread count from the server', async () => {
    await w.notify('commented', 'a')
    await w.notify('mentioned', 'b')
    const { inbox } = await w.tab()
    expect(inbox.items.map(n => n.verb)).toEqual(['mentioned', 'commented'])
    expect(inbox.unread).toBe(2)
    expect(inbox.state).toBe('idle')
    expect(inbox.hasMore).toBe(false)
  })

  it('counts the unread items that it did not load', async () => {
    for (let i = 0; i < 5; i++) await w.notify('commented', `n${i}`)
    const { inbox, client } = await w.tab({ pageSize: 2 })
    expect(inbox.items).toHaveLength(2)
    expect(inbox.unread).toBe(5)
    expect(inbox.hasMore).toBe(true)
    await inbox.loadMore()
    await inbox.loadMore()
    expect(inbox.items).toHaveLength(5)
    expect(inbox.hasMore).toBe(false)
    expect(inbox.unread).toBe(5)
    expect(client.state.queued).toBe(0)
  })

  it('adds a live notification from the per-user room, and tells the listeners', async () => {
    const { inbox } = await w.tab()
    const seen: string[] = []
    inbox.onNotification(n => seen.push(n.verb))
    await w.notify('assigned')
    await settle(w.clock)
    expect(inbox.items.map(n => n.verb)).toEqual(['assigned'])
    expect(inbox.unread).toBe(1)
    expect(seen).toEqual(['assigned'])
  })

  it('marks an item as read at once, offline too, and sends the write when online', async () => {
    const n = await w.notify()
    const { inbox, client } = await w.tab()
    w.network.set('offline')
    await settle(w.clock)
    await inbox.markRead(n.id)
    expect(inbox.unread).toBe(0)
    expect(inbox.items[0]?.read).toBe(true)
    expect(client.state.queued).toBe(1)
    w.network.set('online')
    await settle(w.clock, 1000)
    expect(client.state.queued).toBe(0)
    expect((await w.server.notifications.get('u1', n.id))?.attributes.readAt).not.toBeNull()
  })

  it('archives an item: it is removed from the list', async () => {
    const n = await w.notify()
    const { inbox } = await w.tab()
    await inbox.archive(n.id)
    expect(inbox.items).toEqual([])
    expect(inbox.unread).toBe(0)
    await settle(w.clock)
    expect((await w.server.notifications.get('u1', n.id))?.attributes.archivedAt).not.toBeNull()
  })

  it('rolls back a rejected mark as read, and keeps the item', async () => {
    const { id } = await w.notify()
    const { inbox, client } = await w.tab()
    // The store does not find the notification, so the server rejects the write with 404.
    w.server.notifications.update = async () => null
    await inbox.markRead(id)
    expect(inbox.unread).toBe(0)
    await settle(w.clock)
    expect(client.state.deadLetters).toHaveLength(1)
    expect(inbox.items.map(n => n.id)).toEqual([id])
    expect(inbox.unread).toBe(1)
  })

  it('shows the same unread count in all tabs', async () => {
    const n = await w.notify()
    await w.notify()
    const a = await w.tab()
    const b = await w.tab()
    expect(b.inbox.unread).toBe(2)
    await a.inbox.markRead(n.id)
    await settle(w.clock)
    expect(a.inbox.unread).toBe(1)
    expect(b.inbox.unread).toBe(1)
    await a.inbox.markAllRead()
    await settle(w.clock)
    expect(a.inbox.unread).toBe(0)
    expect(b.inbox.unread).toBe(0)
  })

  it('shows a write of a tab that does not lead in the leader tab too', async () => {
    const first = await w.notify()
    const second = await w.notify()
    const a = await w.tab()
    const b = await w.tab()
    expect(a.client.state.leader).toBe(true)
    await b.inbox.markRead(first.id)
    await b.inbox.archive(second.id)
    await settle(w.clock)
    expect(b.inbox.unread).toBe(0)
    expect(a.inbox.unread).toBe(0)
    expect(a.inbox.items.map(n => n.id)).toEqual([first.id])
  })

  it('marks all as read through the HTTP endpoint, also the items that it did not load', async () => {
    for (let i = 0; i < 4; i++) await w.notify('commented', `n${i}`)
    const { inbox } = await w.tab({ pageSize: 2 })
    await inbox.markAllRead()
    expect(inbox.unread).toBe(0)
    await settle(w.clock)
    expect(await w.server.notifications.unreadCount('u1')).toBe(0)
    expect(inbox.unread).toBe(0)
  })

  it('marks all as read offline: it queues the loaded items, and sends the request when online', async () => {
    for (let i = 0; i < 4; i++) await w.notify('commented', `n${i}`)
    const { inbox, client } = await w.tab({ pageSize: 2 })
    w.network.set('offline')
    await settle(w.clock)
    await inbox.markAllRead()
    expect(inbox.unread).toBe(0)
    expect(inbox.state).not.toBe('error')
    expect(client.state.queued).toBe(2)
    expect(await w.server.notifications.unreadCount('u1')).toBe(4)
    w.network.set('online')
    await settle(w.clock, 1000)
    expect(client.state.queued).toBe(0)
    expect(await w.server.notifications.unreadCount('u1')).toBe(0)
    expect(inbox.unread).toBe(0)
  })

  it('records an error when a page does not load, and loads again on retry', async () => {
    await w.notify()
    let fail = true
    const { inbox } = await w.tab({
      fetch: (path, init) => (fail ? Promise.reject(new Error('offline')) : w.fetch(path, init)),
    })
    expect(inbox.state).toBe('error')
    expect(inbox.items).toEqual([])
    fail = false
    await inbox.load()
    expect(inbox.state).toBe('idle')
    expect(inbox.items).toHaveLength(1)
  })

  it('rolls back mark all as read when the endpoint fails, and retries it', async () => {
    await w.notify()
    let fail = false
    const { inbox } = await w.tab({
      fetch: (path, init) =>
        fail ? Promise.resolve(new Response('', { status: 500 })) : w.fetch(path, init),
    })
    fail = true
    await inbox.markAllRead()
    expect(inbox.unread).toBe(1)
    expect(inbox.state).toBe('error')
    fail = false
    await inbox.retry()
    expect(inbox.unread).toBe(0)
    expect(inbox.state).toBe('idle')
  })

  it('gives a text for each notification, which the host can change', async () => {
    await w.notify('commented', 'n1', 'ana')
    const { inbox } = await w.tab({ describe: n => `${n.actor.id}!` })
    expect(inbox.describe(inbox.items[0]!)).toBe('ana!')
    const plain = await w.tab()
    expect(plain.inbox.describe(plain.inbox.items[0]!)).toBe('ana commented on note n1')
  })
})

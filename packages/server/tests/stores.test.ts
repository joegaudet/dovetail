import { describe, expect, it } from 'vitest'
import { MemoryDocPersistence, MemoryNotificationStore } from '../src/index.ts'
import type { NotificationResource } from '@dovetail-ts/protocol'

const make = (id: string, createdAt: string): NotificationResource => ({
  type: 'notification',
  id,
  attributes: { verb: 'commented', createdAt, readAt: null, seenAt: null, archivedAt: null },
  relationships: {
    actor: { data: { type: 'user', id: 'u1' } },
    target: { data: { type: 'note', id: '1' } },
  },
})

describe('MemoryNotificationStore', () => {
  it('lists the newest first, in pages, with a cursor for the next page', async () => {
    const store = new MemoryNotificationStore()
    for (let i = 1; i <= 5; i++) await store.add('u1', make(`n${i}`, `2026-12-03T10:00:0${i}.000Z`))
    const first = await store.list('u1', { limit: 2 })
    expect(first.data.map(n => n.id)).toEqual(['n5', 'n4'])
    const second = await store.list('u1', { limit: 2, before: first.next ?? '' })
    expect(second.data.map(n => n.id)).toEqual(['n3', 'n2'])
    const last = await store.list('u1', { limit: 2, before: second.next ?? '' })
    expect(last).toEqual({ data: [expect.objectContaining({ id: 'n1' })], next: null })
  })

  it('filters unread, all and archived, and counts the unread', async () => {
    const store = new MemoryNotificationStore()
    await store.add('u1', make('n1', '2026-12-03T10:00:01.000Z'))
    await store.add('u1', make('n2', '2026-12-03T10:00:02.000Z'))
    await store.add('u1', make('n3', '2026-12-03T10:00:03.000Z'))
    await store.update('u1', 'n1', { readAt: '2026-12-03T11:00:00.000Z' })
    await store.update('u1', 'n2', { archivedAt: '2026-12-03T11:00:00.000Z' })
    const ids = async (filter: 'unread' | 'all' | 'archived') =>
      (await store.list('u1', { filter })).data.map(n => n.id)
    expect(await ids('unread')).toEqual(['n3'])
    expect(await ids('all')).toEqual(['n3', 'n1'])
    expect(await ids('archived')).toEqual(['n2'])
    expect(await store.unreadCount('u1')).toBe(1)
    expect(await store.update('u1', 'nope', { readAt: null })).toBeNull()
    expect(await store.list('u2', {})).toEqual({ data: [], next: null })
  })

  it('marks all as read, and gives only the changed notifications', async () => {
    const store = new MemoryNotificationStore()
    await store.add('u1', make('n1', '2026-12-03T10:00:01.000Z'))
    await store.add('u1', make('n2', '2026-12-03T10:00:02.000Z'))
    await store.update('u1', 'n1', { readAt: '2026-12-03T10:30:00.000Z' })
    const changed = await store.markAllRead('u1', '2026-12-03T11:00:00.000Z')
    expect(changed.map(n => n.id)).toEqual(['n2'])
    expect(await store.unreadCount('u1')).toBe(0)
  })

  it('gives copies, so a caller cannot change the stored state', async () => {
    const store = new MemoryNotificationStore()
    const n = make('n1', '2026-12-03T10:00:01.000Z')
    await store.add('u1', n)
    n.attributes.verb = 'changed'
    expect((await store.get('u1', 'n1'))?.attributes.verb).toBe('commented')
  })
})

describe('MemoryDocPersistence', () => {
  it('keeps the updates of each document in order', async () => {
    const docs = new MemoryDocPersistence()
    await docs.append('r', 'body', 'AA==')
    await docs.append('r', 'body', 'AQ==')
    await docs.append('r', 'title', 'Ag==')
    expect(await docs.load('r', 'body')).toEqual(['AA==', 'AQ=='])
    expect(await docs.load('r', 'none')).toEqual([])
  })
})

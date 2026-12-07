// The cases of the store contracts. Each store of the server runs them: the memory stores, and the
// Postgres stores (ADR 0028).
import { describe, expect, it } from 'vitest'
import { toBase64 } from '@dovetail-ts/protocol'
import type { NotificationResource } from '@dovetail-ts/protocol'
import { TooLargeError } from '../src/index.ts'
import type { DocPersistence, NotificationStore } from '../src/index.ts'

export const notification = (id: string, createdAt: string): NotificationResource => ({
  type: 'notification',
  id,
  attributes: { verb: 'commented', createdAt, readAt: null, seenAt: null, archivedAt: null },
  relationships: {
    actor: { data: { type: 'user', id: 'u1' } },
    target: { data: { type: 'note', id: '1' } },
  },
})

const at = (second: number) => `2026-12-03T10:00:0${second}.000Z`

/** The cases of a NotificationStore. `make` gives an empty store. */
export function notificationStoreCases(name: string, make: () => Promise<NotificationStore>) {
  describe(name, () => {
    it('lists the newest first, in pages, with a cursor for the next page', async () => {
      const store = await make()
      for (let i = 1; i <= 5; i++) await store.add('u1', notification(`n${i}`, at(i)))
      const first = await store.list('u1', { limit: 2 })
      expect(first.data.map(n => n.id)).toEqual(['n5', 'n4'])
      const second = await store.list('u1', { limit: 2, before: first.next ?? '' })
      expect(second.data.map(n => n.id)).toEqual(['n3', 'n2'])
      const last = await store.list('u1', { limit: 2, before: second.next ?? '' })
      expect(last).toEqual({ data: [expect.objectContaining({ id: 'n1' })], next: null })
      expect(await store.list('u1', { before: 'nope' })).toEqual({ data: [], next: null })
    })

    it('uses the default page size for a limit that is not a finite number', async () => {
      const store = await make()
      await store.add('u1', notification('n1', at(1)))
      await store.add('u1', notification('n2', at(2)))
      const page = await store.list('u1', { limit: Number.NaN })
      expect(page.data.map(n => n.id)).toEqual(['n2', 'n1'])
    })

    it('gives the next page also when the cursor notification left the filter', async () => {
      const store = await make()
      for (let i = 1; i <= 4; i++) await store.add('u1', notification(`n${i}`, at(i)))
      const first = await store.list('u1', { filter: 'unread', limit: 2 })
      expect(first.next).toBe('n3')
      await store.update('u1', 'n3', { readAt: '2026-12-03T11:00:00.000Z' })
      const second = await store.list('u1', { filter: 'unread', limit: 2, before: 'n3' })
      expect(second).toEqual({
        data: [expect.objectContaining({ id: 'n2' }), expect.objectContaining({ id: 'n1' })],
        next: null,
      })
    })

    it('filters unread, all and archived, and counts the unread', async () => {
      const store = await make()
      await store.add('u1', notification('n1', at(1)))
      await store.add('u1', notification('n2', at(2)))
      await store.add('u1', notification('n3', at(3)))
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

    it('changes only the given times, and a null time clears it', async () => {
      const store = await make()
      await store.add('u1', notification('n1', at(1)))
      await store.update('u1', 'n1', { readAt: '2026-12-03T11:00:00.000Z' })
      const changed = await store.update('u1', 'n1', { seenAt: '2026-12-03T12:00:00.000Z' })
      expect(changed?.attributes).toMatchObject({
        verb: 'commented',
        readAt: '2026-12-03T11:00:00.000Z',
        seenAt: '2026-12-03T12:00:00.000Z',
        archivedAt: null,
      })
      await store.update('u1', 'n1', { readAt: null })
      expect((await store.get('u1', 'n1'))?.attributes.readAt).toBeNull()
      expect(await store.unreadCount('u1')).toBe(1)
    })

    it('marks all as read, and gives only the changed notifications, the oldest first', async () => {
      const store = await make()
      for (let i = 1; i <= 4; i++) await store.add('u1', notification(`n${i}`, at(i)))
      await store.add('u2', notification('other', at(5)))
      await store.update('u1', 'n1', { readAt: '2026-12-03T10:30:00.000Z' })
      await store.update('u1', 'n4', { archivedAt: '2026-12-03T10:30:00.000Z' })
      const changed = await store.markAllRead('u1', '2026-12-03T11:00:00.000Z')
      expect(changed.map(n => [n.id, n.attributes.readAt])).toEqual([
        ['n2', '2026-12-03T11:00:00.000Z'],
        ['n3', '2026-12-03T11:00:00.000Z'],
      ])
      expect(await store.unreadCount('u1')).toBe(0)
      expect(await store.unreadCount('u2')).toBe(1)
    })

    it('keeps the notifications of each user apart', async () => {
      const store = await make()
      await store.add('u1', notification('n1', at(1)))
      await store.add('u2', notification('n1', at(2)))
      await store.update('u2', 'n1', { readAt: '2026-12-03T11:00:00.000Z' })
      expect((await store.get('u1', 'n1'))?.attributes.readAt).toBeNull()
      expect((await store.get('u2', 'n1'))?.attributes.createdAt).toBe(at(2))
      expect(await store.get('u3', 'n1')).toBeNull()
    })

    it('gives copies, so a caller cannot change the stored state', async () => {
      const store = await make()
      const n = notification('n1', at(1))
      await store.add('u1', n)
      n.attributes.verb = 'changed'
      const got = await store.get('u1', 'n1')
      expect(got?.attributes.verb).toBe('commented')
      if (got) got.attributes.verb = 'changed'
      expect((await store.get('u1', 'n1'))?.attributes.verb).toBe('commented')
      expect(await store.get('u1', 'n1')).toEqual(notification('n1', at(1)))
    })
  })
}

/** A DocPersistence that can compact its documents. */
export type CompactingDocPersistence = DocPersistence & {
  compact: NonNullable<DocPersistence['compact']>
}

/** A merge for the tests: the bytes of each update, one after the other. */
export const joinBytes = (updates: Uint8Array[]): Uint8Array =>
  new Uint8Array(updates.flatMap(update => [...update]))

/** The base64 of a text, as a stored update. */
export const b64 = (text: string): string => toBase64(new TextEncoder().encode(text))

/** The cases of a DocPersistence. `make` gives an empty store with the `maxDocBytes` limit. */
export function docPersistenceCases(
  name: string,
  make: (options?: { maxDocBytes?: number }) => Promise<CompactingDocPersistence>,
) {
  describe(name, () => {
    it('keeps the updates of each document in order', async () => {
      const docs = await make()
      await docs.append('r', 'body', 'AA==')
      await docs.append('r', 'body', 'AQ==')
      await docs.append('r', 'title', 'Ag==')
      await docs.append('other', 'body', 'Aw==')
      expect(await docs.load('r', 'body')).toEqual(['AA==', 'AQ=='])
      expect(await docs.load('r', 'title')).toEqual(['Ag=='])
      expect(await docs.load('r', 'none')).toEqual([])
    })

    it('refuses an update over maxDocBytes, and keeps the updates before it', async () => {
      const docs = await make({ maxDocBytes: 8 })
      await docs.append('r', 'd', 'AAEC')
      await docs.append('r', 'd', 'AAED')
      await expect(Promise.resolve().then(() => docs.append('r', 'd', 'AAEE'))).rejects.toThrow(
        TooLargeError,
      )
      await expect(
        Promise.resolve().then(() => docs.append('r', 'new', 'x'.repeat(9))),
      ).rejects.toThrow(TooLargeError)
      expect(await docs.load('r', 'd')).toEqual(['AAEC', 'AAED'])
      expect(await docs.load('r', 'new')).toEqual([])
    })

    it('compacts the updates of a document into one, and frees their size', async () => {
      const docs = await make({ maxDocBytes: 12 })
      await docs.append('r', 'd', b64('ab'))
      await docs.append('r', 'd', b64('cd'))
      await docs.append('r', 'd', b64('ef'))
      await docs.append('r', 'other', b64('xy'))
      // 'abcdef' is 8 bytes of base64, not 12: the next 4 bytes fit after the compaction.
      expect(await docs.compact('r', 'd', joinBytes)).toBe(true)
      expect(await docs.load('r', 'd')).toEqual([b64('abcdef')])
      expect(await docs.load('r', 'other')).toEqual([b64('xy')])
      await docs.append('r', 'd', b64('gh'))
      expect(await docs.load('r', 'd')).toEqual([b64('abcdef'), b64('gh')])
      await expect(Promise.resolve().then(() => docs.append('r', 'd', 'A'))).rejects.toThrow(
        TooLargeError,
      )
    })

    it('does not compact a document with one update or less, and keeps all when merge throws', async () => {
      const docs = await make()
      expect(await docs.compact('r', 'none', joinBytes)).toBe(false)
      await docs.append('r', 'd', b64('ab'))
      expect(await docs.compact('r', 'd', joinBytes)).toBe(false)
      await docs.append('r', 'd', b64('cd'))
      const fail = () => {
        throw new Error('bad update')
      }
      await expect(Promise.resolve().then(() => docs.compact('r', 'd', fail))).rejects.toThrow(
        'bad update',
      )
      expect(await docs.load('r', 'd')).toEqual([b64('ab'), b64('cd')])
    })
  })
}

import { describe, expect, it } from 'vitest'
import { NOTIFICATION_TYPE, isUserRoom, parseMessage, userRoom } from '../src/index.ts'
import type { NotificationResource } from '../src/index.ts'

const notification: NotificationResource = {
  type: NOTIFICATION_TYPE,
  id: 'n1',
  attributes: {
    verb: 'commented',
    createdAt: '2026-12-03T10:00:00.000Z',
    readAt: null,
    seenAt: null,
    archivedAt: null,
  },
  relationships: {
    actor: { data: { type: 'user', id: 'u2' } },
    target: { data: { type: 'note', id: 'note-7' } },
  },
}

describe('the per-user room', () => {
  it('has one room name for each user', () => {
    expect(userRoom('u1')).toBe('user:u1')
    expect(isUserRoom('user:u1')).toBe(true)
    expect(isUserRoom('note:1')).toBe(false)
  })

  it('refuses an empty user id', () => {
    expect(() => userRoom('')).toThrow(/user id/)
  })
})

describe('a notification on the store feed', () => {
  const feed = (resource: unknown) => ({
    type: 'feed',
    room: userRoom('u1'),
    cursor: 'c1',
    ops: [{ op: 'upsert', document: { data: resource } }],
  })

  it('is valid with an actor, a verb, a target, a time and the read and seen state', () => {
    const result = parseMessage(feed(notification), { from: 'server' })
    expect(result.ok).toBe(true)
  })

  it('is invalid without a verb', () => {
    const { verb: _verb, ...attributes } = notification.attributes
    const result = parseMessage(feed({ ...notification, attributes }), { from: 'server' })
    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-message' } })
    expect(result.ok || result.error.path).toBe('ops[0].document.data.attributes.verb')
  })

  it('is invalid when the read time is not a date-time or null', () => {
    const attributes = { ...notification.attributes, readAt: 'yesterday' }
    const result = parseMessage(feed({ ...notification, attributes }), { from: 'server' })
    expect(result.ok || result.error.path).toBe('ops[0].document.data.attributes.readAt')
  })

  it('is invalid without an actor or a target', () => {
    const result = parseMessage(feed({ ...notification, relationships: {} }), { from: 'server' })
    expect(result.ok || result.error.path).toBe('ops[0].document.data.relationships.actor')
  })
})

import { describe, expect, it } from 'vitest'
import { MemoryDocPersistence, MemoryNotificationStore } from '../src/index.ts'
import { docPersistenceCases, notificationStoreCases } from './store-cases.ts'

notificationStoreCases('MemoryNotificationStore', async () => new MemoryNotificationStore())
docPersistenceCases('MemoryDocPersistence', async options => new MemoryDocPersistence(options))

describe('MemoryNotificationStore reads', () => {
  it('does not keep a user that it only read', async () => {
    const store = new MemoryNotificationStore()
    await store.list('nobody', {})
    await store.unreadCount('nobody')
    expect(store.users).toBe(0)
  })
})

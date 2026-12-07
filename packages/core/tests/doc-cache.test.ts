import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { IndexedDBDocCache, openDocCacheDB, openDovetailDB } from '../src/index.ts'
import { installFakeIndexedDB } from '../../test-support/src/index.ts'

const bytes = (...values: number[]) => new Uint8Array(values)

function deleteDatabase(name: string): Promise<string> {
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase(name)
    request.onblocked = () => resolve('blocked')
    request.onsuccess = () => resolve('deleted')
  })
}

describe('IndexedDBDocCache', () => {
  let uninstall = () => {}
  beforeEach(() => (uninstall = installFakeIndexedDB()))
  afterEach(() => uninstall())

  it('keeps the last snapshot of each document', async () => {
    const cache = new IndexedDBDocCache(openDocCacheDB())
    expect(await cache.load('note:1', 'body')).toBeUndefined()
    await cache.save('note:1', 'body', bytes(1))
    await cache.save('note:1', 'body', bytes(2))
    await cache.save('note:1', 'title', bytes(3))
    expect(await cache.load('note:1', 'body')).toEqual(bytes(2))
    expect(await cache.load('note:1', 'title')).toEqual(bytes(3))
    expect(await cache.load('note:2', 'body')).toBeUndefined()
  })

  it('keeps the snapshots after a reload', async () => {
    const db = await openDocCacheDB()
    await new IndexedDBDocCache(db).save('note:1', 'body', bytes(4))
    db.close()
    expect(await new IndexedDBDocCache(await openDocCacheDB()).load('note:1', 'body')).toEqual(
      bytes(4),
    )
  })

  it('is a database of its own: a delete of the cache keeps the updates that wait', async () => {
    const main = await openDovetailDB()
    await main.add('docs', { room: 'note:1', doc: 'body', update: bytes(9) })
    const cacheDb = await openDocCacheDB()
    await new IndexedDBDocCache(cacheDb).save('note:1', 'body', bytes(5))
    cacheDb.close()
    expect(main.version).toBe(1)
    expect(await deleteDatabase('dovetail-cache')).toBe('deleted')
    expect(await main.getAll('docs')).toHaveLength(1)
    main.close()
  })
})

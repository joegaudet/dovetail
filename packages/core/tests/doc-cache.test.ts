import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDB } from 'idb'
import { IndexedDBDocCache, openDovetailDB } from '../src/index.ts'
import { installFakeIndexedDB } from '../../test-support/src/index.ts'

const bytes = (...values: number[]) => new Uint8Array(values)

describe('IndexedDBDocCache', () => {
  let uninstall = () => {}
  beforeEach(() => (uninstall = installFakeIndexedDB()))
  afterEach(() => uninstall())

  it('keeps the last snapshot of each document', async () => {
    const cache = new IndexedDBDocCache(openDovetailDB())
    expect(await cache.load('note:1', 'body')).toBeUndefined()
    await cache.save('note:1', 'body', bytes(1))
    await cache.save('note:1', 'body', bytes(2))
    await cache.save('note:1', 'title', bytes(3))
    expect(await cache.load('note:1', 'body')).toEqual(bytes(2))
    expect(await cache.load('note:1', 'title')).toEqual(bytes(3))
    expect(await cache.load('note:2', 'body')).toBeUndefined()
  })

  it('keeps the snapshots after a reload', async () => {
    const db = await openDovetailDB()
    await new IndexedDBDocCache(db).save('note:1', 'body', bytes(4))
    db.close()
    expect(await new IndexedDBDocCache(await openDovetailDB()).load('note:1', 'body')).toEqual(
      bytes(4),
    )
  })

  it('adds the snapshots to a database of version 1, and keeps its rows', async () => {
    const old = await openDB('dovetail', 1, {
      upgrade(db) {
        db.createObjectStore('writes', { keyPath: 'id' }).createIndex('seq', 'seq')
        db.createObjectStore('dead', { keyPath: 'id' }).createIndex('seq', 'seq')
        db.createObjectStore('docs', { autoIncrement: true }).createIndex('doc', ['room', 'doc'])
      },
    })
    await old.add('docs', { room: 'note:1', doc: 'body', update: bytes(9) })
    old.close()
    const db = await openDovetailDB()
    expect(await db.getAll('docs')).toHaveLength(1)
    await new IndexedDBDocCache(db).save('note:1', 'body', bytes(5))
    expect(await new IndexedDBDocCache(db).load('note:1', 'body')).toEqual(bytes(5))
  })
})

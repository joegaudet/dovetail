import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DocStorage } from '@dovetail-ts/crdt'
import { IndexedDBDocStorage, openDovetailDB } from '../src/index.ts'
import { installFakeIndexedDB } from '../../test-support/src/index.ts'

const bytes = (...values: number[]) => new Uint8Array(values)

describe('IndexedDBDocStorage', () => {
  let uninstall = () => {}
  beforeEach(() => (uninstall = installFakeIndexedDB()))
  afterEach(() => uninstall())

  const storage = async (): Promise<DocStorage> => new IndexedDBDocStorage(await openDovetailDB())

  it('keeps the updates of each document in the order they came', async () => {
    const s = await storage()
    await s.append('note:1', 'body', bytes(1))
    await s.append('note:1', 'body', bytes(2))
    await s.append('note:1', 'title', bytes(3))
    expect(await s.load('note:1', 'body')).toEqual([bytes(1), bytes(2)])
    expect(await s.load('note:2', 'body')).toEqual([])
  })

  it('lists the documents that have updates, and forgets the updates of a cleared document', async () => {
    const s = await storage()
    await s.append('note:1', 'body', bytes(1))
    await s.append('note:2', 'body', bytes(2))
    await s.append('note:2', 'body', bytes(3))
    await s.clear('note:1', 'body')
    expect(await s.docs()).toEqual([{ room: 'note:2', doc: 'body' }])
    expect(await s.load('note:1', 'body')).toEqual([])
  })

  it('clears only the updates that it loaded or appended, so another tab keeps its updates', async () => {
    const db = await openDovetailDB()
    const tabA = new IndexedDBDocStorage(db)
    const tabB = new IndexedDBDocStorage(db)
    await tabA.append('note:1', 'body', bytes(1))
    await tabB.append('note:1', 'body', bytes(2))
    await tabA.clear('note:1', 'body')
    expect(await tabB.load('note:1', 'body')).toEqual([bytes(2)])
    // B loaded (and so sent) both rows. A row that came after the load stays.
    await tabA.append('note:1', 'body', bytes(3))
    await tabB.clear('note:1', 'body')
    expect(await tabA.load('note:1', 'body')).toEqual([bytes(3)])
  })

  it('takes a promise of the database, so a host can make it before the database opens', async () => {
    const s = new IndexedDBDocStorage(openDovetailDB())
    await s.append('note:1', 'body', bytes(1))
    expect(await s.load('note:1', 'body')).toEqual([bytes(1)])
  })

  it('keeps a copy, so a change to the bytes after append does not change the store', async () => {
    const s = await storage()
    const update = bytes(1, 2)
    await s.append('a', 'd', update)
    update[0] = 9
    expect(await s.load('a', 'd')).toEqual([bytes(1, 2)])
  })

  it('keeps the updates after a reload', async () => {
    const db = await openDovetailDB()
    await new IndexedDBDocStorage(db).append('a', 'd', bytes(7))
    db.close()
    const again = new IndexedDBDocStorage(await openDovetailDB())
    expect(await again.load('a', 'd')).toEqual([bytes(7)])
  })
})

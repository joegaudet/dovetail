import { describe, expect, it } from 'vitest'
import { MemoryDocStorage } from '../src/index.ts'
import type { DocStorage } from '../src/index.ts'

const bytes = (...values: number[]) => new Uint8Array(values)

describe('MemoryDocStorage', () => {
  it('keeps the updates of each document in the order they came', async () => {
    const storage: DocStorage = new MemoryDocStorage()
    await storage.append('note:1', 'body', bytes(1))
    await storage.append('note:1', 'body', bytes(2))
    await storage.append('note:1', 'title', bytes(3))
    expect(await storage.load('note:1', 'body')).toEqual([bytes(1), bytes(2)])
    expect(await storage.load('note:2', 'body')).toEqual([])
  })

  it('lists the documents that have updates, and forgets the updates of a cleared document', async () => {
    const storage = new MemoryDocStorage()
    await storage.append('note:1', 'body', bytes(1))
    await storage.append('note:2', 'body', bytes(2))
    await storage.clear('note:1', 'body')
    expect(await storage.docs()).toEqual([{ room: 'note:2', doc: 'body' }])
    expect(await storage.load('note:1', 'body')).toEqual([])
  })

  it('keeps a copy, so a change to the bytes after append does not change the store', async () => {
    const storage = new MemoryDocStorage()
    const update = bytes(1, 2)
    await storage.append('a', 'd', update)
    update[0] = 9
    expect(await storage.load('a', 'd')).toEqual([bytes(1, 2)])
  })
})

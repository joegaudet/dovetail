import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { StoreOp } from '@dovetail-ts/protocol'
import { WriteQueue, openDovetailDB } from '../src/index.ts'
import { installFakeIndexedDB } from '../../test-support/src/index.ts'

const edit = (id: string, title = 'x'): StoreOp => ({
  op: 'upsert',
  document: { data: { type: 'note', id, attributes: { title } } },
})
const comment = (id: string, noteId: string): StoreOp => ({
  op: 'upsert',
  document: {
    data: { type: 'comment', id, relationships: { note: { data: { type: 'note', id: noteId } } } },
  },
})

describe('WriteQueue', () => {
  let uninstall = () => {}
  beforeEach(() => (uninstall = installFakeIndexedDB()))
  afterEach(() => uninstall())

  const queue = async () => new WriteQueue(await openDovetailDB())

  it('keeps writes in order, and they stay after a reload', async () => {
    const db = await openDovetailDB()
    const q = new WriteQueue(db)
    await q.add({ id: 'w1', room: 'r', op: edit('1') })
    await q.add({ id: 'w2', room: 'r', op: edit('2') })
    db.close()
    const again = await queue()
    expect((await again.writes()).map(w => w.id)).toEqual(['w1', 'w2'])
  })

  it('makes a write depend on the earlier writes of the records that it uses', async () => {
    const q = await queue()
    await q.add({ id: 'w1', room: 'r', op: edit('tmp-1') })
    await q.add({ id: 'w2', room: 'r', op: edit('9') })
    const w3 = await q.add({ id: 'w3', room: 'r', op: comment('tmp-2', 'tmp-1') })
    const w4 = await q.add({ id: 'w4', room: 'r', op: edit('tmp-1', 'y') })
    expect(w3.dependsOn).toEqual(['w1'])
    expect(w4.dependsOn).toEqual(['w1'])
  })

  it('gives the next write that is ready: its dependencies are done', async () => {
    const q = await queue()
    await q.add({ id: 'w1', room: 'r', op: edit('tmp-1') })
    await q.add({ id: 'w2', room: 'r', op: comment('c', 'tmp-1') })
    await q.add({ id: 'w3', room: 'r', op: edit('9') })
    await q.deadLetter('w1', 422, [{ title: 'Invalid' }])
    expect((await q.next())?.id).toBe('w3')
    await q.remove('w3')
    expect(await q.next()).toBeUndefined()
  })

  it('moves a rejected write to the dead letters, and back on retry', async () => {
    const q = await queue()
    await q.add({ id: 'w1', room: 'r', op: edit('1') })
    await q.deadLetter('w1', 422, [{ title: 'Invalid' }])
    expect(await q.writes()).toEqual([])
    expect(await q.deadLetters()).toEqual([
      expect.objectContaining({ id: 'w1', status: 422, errors: [{ title: 'Invalid' }] }),
    ])
    await q.retry('w1')
    expect((await q.writes()).map(w => w.id)).toEqual(['w1'])
    expect(await q.deadLetters()).toEqual([])
  })

  it('discards a dead letter and each write that depends on it', async () => {
    const q = await queue()
    await q.add({ id: 'w1', room: 'r', op: edit('tmp-1') })
    await q.add({ id: 'w2', room: 'r', op: comment('tmp-2', 'tmp-1') })
    await q.add({
      id: 'w3',
      room: 'r',
      op: { op: 'delete', ref: { type: 'comment', id: 'tmp-2' } },
    })
    await q.add({ id: 'w4', room: 'r', op: edit('9') })
    await q.deadLetter('w1', 422, [])
    expect(await q.discard('w1')).toEqual(['w1', 'w2', 'w3'])
    expect((await q.writes()).map(w => w.id)).toEqual(['w4'])
    expect(await q.deadLetters()).toEqual([])
  })

  it('remaps temporary ids in the queued writes', async () => {
    const q = await queue()
    await q.add({ id: 'w1', room: 'r', op: comment('tmp-2', 'tmp-1') })
    await q.remap(new Map([['note:tmp-1', '41']]))
    expect((await q.writes())[0]?.op).toEqual(comment('tmp-2', '41'))
  })

  it('counts the attempts of a write', async () => {
    const q = await queue()
    await q.add({ id: 'w1', room: 'r', op: edit('1') })
    await q.attempted('w1')
    expect((await q.writes())[0]?.attempts).toBe(1)
  })
})

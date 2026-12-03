import { afterEach, describe, expect, it } from 'vitest'
import { applySyncStep, MemoryDocStorage, syncStep1 } from '@dovetail-ts/crdt'
import type { DocHandle } from '@dovetail-ts/crdt'
import * as Y from 'yjs'
import { YjsDocHandle, yjsEngine } from '../src/index.ts'

const REMOTE = 'remote'
const open: DocHandle[] = []

function make(): YjsDocHandle {
  const handle = yjsEngine().create()
  open.push(handle)
  return handle
}

/** Sends each local update of `a` to `b`, and back. Returns a function that stops it. */
function pipe(a: DocHandle, b: DocHandle): () => void {
  const stopA = a.onUpdate((update, origin) => {
    if (origin !== REMOTE) b.applyUpdate(update, REMOTE)
  })
  const stopB = b.onUpdate((update, origin) => {
    if (origin !== REMOTE) a.applyUpdate(update, REMOTE)
  })
  return () => {
    stopA()
    stopB()
  }
}

/** The two steps of the protocol sync, in both directions. */
function sync(a: DocHandle, b: DocHandle): void {
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const) {
    const answer = applySyncStep(to, syncStep1(from))
    if (answer) applySyncStep(from, answer, REMOTE)
  }
}

const text = (handle: YjsDocHandle) => handle.doc.getText('body').toString()

afterEach(() => {
  for (const handle of open.splice(0)) handle.destroy()
})

describe('yjsEngine', () => {
  it('reports every capability', () => {
    expect(yjsEngine().capabilities).toEqual({
      tiptap: true,
      cursors: true,
      undo: true,
      history: true,
      commentAnchors: true,
    })
    expect(yjsEngine().name).toBe('yjs')
  })

  it('loads a document from a snapshot', () => {
    const a = make()
    a.doc.getText('body').insert(0, 'hello')
    const b = yjsEngine().load(a.snapshot())
    open.push(b)
    expect(text(b)).toBe('hello')
    expect(b.engine.name).toBe('yjs')
  })

  it('converges two documents through a pipe', () => {
    const a = make()
    const b = make()
    pipe(a, b)
    a.doc.getText('body').insert(0, 'abc')
    b.doc.getText('body').insert(3, 'def')
    expect(text(a)).toBe('abcdef')
    expect(text(b)).toBe('abcdef')
  })

  it('converges with the doc-sync steps', () => {
    const a = make()
    const b = make()
    a.doc.getText('body').insert(0, 'left ')
    b.doc.getText('body').insert(0, 'right')
    sync(a, b)
    expect(text(a)).toBe(text(b))
    expect(text(a)).toContain('left')
    expect(text(a)).toContain('right')
  })

  it('merges offline edits later through DocStorage', async () => {
    const storage = new MemoryDocStorage()
    const a = make()
    const b = make()
    const stop = pipe(a, b)
    a.doc.getText('body').insert(0, 'shared ')
    stop()

    // A is offline: its local updates wait in the storage.
    const pending: Promise<void>[] = []
    a.onUpdate((update, origin) => {
      if (origin !== REMOTE) pending.push(storage.append('note:1', 'body', update))
    })
    a.doc.getText('body').insert(7, 'offline')
    b.doc.getText('body').insert(0, 'online ')
    await Promise.all(pending)
    expect(await storage.docs()).toEqual([{ room: 'note:1', doc: 'body' }])

    // Online again: send the stored updates, sync, and clear the storage.
    for (const update of await storage.load('note:1', 'body')) b.applyUpdate(update, REMOTE)
    await storage.clear('note:1', 'body')
    sync(a, b)

    expect(text(a)).toBe(text(b))
    expect(text(a)).toContain('offline')
    expect(text(a)).toContain('online')
    expect(await storage.docs()).toEqual([])
  })

  it('keeps shared maps in the document', () => {
    const a = make()
    const b = make()
    pipe(a, b)
    const seen: string[][] = []
    b.map('dovetail:threads').onChange(keys => seen.push(keys))
    a.map('dovetail:threads').set('t1', { body: 'Fix', resolved: false })
    expect(b.map('dovetail:threads').get('t1')).toEqual({ body: 'Fix', resolved: false })
    expect(b.map('dovetail:threads').entries()).toEqual([['t1', { body: 'Fix', resolved: false }]])
    a.map('dovetail:threads').delete('t1')
    expect(b.map('dovetail:threads').get('t1')).toBeUndefined()
    expect(seen).toEqual([['t1'], ['t1']])
  })
})

describe('awareness', () => {
  it('sends the local state and applies remote states', () => {
    const a = make()
    const b = make()
    const changes: unknown[] = []
    a.awareness.onChange(change => {
      changes.push(change)
      if (change.local) b.awareness.applyRemoteState('s-a', a.awareness.getLocalState())
    })
    a.awareness.setLocalStateField('user', { id: 'u1', name: 'Ann' })
    expect(changes).toEqual([
      { added: [], updated: [a.awareness.clientId], removed: [], local: true },
    ])
    expect(b.awareness.getStates().get('s-a')).toEqual({ user: { id: 'u1', name: 'Ann' } })

    const seen: unknown[] = []
    b.awareness.onChange(change => seen.push(change))
    b.awareness.applyRemoteState('s-a', { user: { id: 'u1', name: 'Ann' }, typing: true })
    b.awareness.applyRemoteState('s-a', null)
    expect(seen).toEqual([
      { added: [], updated: ['s-a'], removed: [], local: false },
      { added: [], updated: [], removed: ['s-a'], local: false },
    ])
    expect([...b.awareness.getStates().keys()]).toEqual([b.awareness.clientId])
  })

  it('keeps remote states in the y-protocols awareness under ids that are not the local id', () => {
    const b = make()
    b.awareness.applyRemoteState('s-a', { user: { name: 'Ann' } })
    const ids = [...b.yAwareness.getStates().keys()]
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    expect(ids).toContain(b.doc.clientID)
  })
})

describe('undo scopes', () => {
  it('undoes only the changes of its origin', () => {
    const a = make()
    const b = make()
    pipe(a, b)
    const mine = a.undoScope('me')
    a.doc.transact(() => a.doc.getText('body').insert(0, 'mine '), 'me')
    b.doc.getText('body').insert(0, 'theirs ')
    expect(mine.canUndo).toBe(true)
    expect(mine.undo()).toBe(true)
    expect(text(a)).toBe('theirs ')
    expect(text(b)).toBe('theirs ')
    expect(mine.redo()).toBe(true)
    expect(text(b)).toContain('mine')
    mine.destroy()
  })
})

describe('relative positions', () => {
  it('follow edits before them', () => {
    const a = make()
    const b = make()
    pipe(a, b)
    a.doc.getText('body').insert(0, 'hello world')
    const position = a.relativePosition('body', 6)
    b.doc.getText('body').insert(0, '>> ')
    expect(a.absolutePosition(position)).toBe(9)
    expect(b.absolutePosition(position)).toBe(9)
  })
})

describe('versions', () => {
  it('creates, lists, opens and restores versions that sync', () => {
    let now = Date.parse('2026-12-03T10:00:00.000Z')
    const a = yjsEngine({ now: () => now }).create()
    const b = make()
    open.push(a)
    pipe(a, b)
    a.doc.getText('body').insert(0, 'first draft')
    a.map('dovetail:threads').set('t1', { body: 'keep me' })
    let changed = 0
    b.versions.onChange(() => changed++)

    const v1 = a.versions.create({ name: 'Draft', by: 'u1' })
    expect(v1).toEqual({
      id: v1.id,
      name: 'Draft',
      createdAt: '2026-12-03T10:00:00.000Z',
      by: 'u1',
    })
    expect(b.versions.list()).toEqual([v1])
    expect(changed).toBe(1)

    now += 1000
    b.doc.getText('body').delete(0, 6)
    b.doc.getText('body').insert(5, ' and more')
    const v2 = b.versions.create()
    expect(v2.name).toBe('Version 2')
    expect(a.versions.list().map(v => v.id)).toEqual([v1.id, v2.id])

    const preview = a.versions.open(v1.id) as YjsDocHandle
    expect(preview.doc.getText('body').toString()).toBe('first draft')
    preview.destroy()

    b.versions.restore(v1.id, 'restore')
    expect(text(a)).toBe('first draft')
    expect(text(b)).toBe('first draft')
    expect(a.map('dovetail:threads').get('t1')).toEqual({ body: 'keep me' })
    expect(a.versions.list()).toHaveLength(2)
  })

  it('restores the XML content of an editor', () => {
    const a = make()
    const fragment = a.doc.getXmlFragment('default')
    const paragraph = new Y.XmlElement('paragraph')
    paragraph.insert(0, [new Y.XmlText('one')])
    fragment.insert(0, [paragraph])
    const v1 = a.versions.create()
    fragment.delete(0, 1)
    expect(fragment.toString()).toBe('')
    a.versions.restore(v1.id)
    expect(fragment.toString()).toBe('<paragraph>one</paragraph>')
  })

  it('throws a clear error for a version that does not exist', () => {
    expect(() => make().versions.open('nope')).toThrow('No version "nope"')
  })
})

it('is a YjsDocHandle', () => {
  expect(make()).toBeInstanceOf(YjsDocHandle)
})

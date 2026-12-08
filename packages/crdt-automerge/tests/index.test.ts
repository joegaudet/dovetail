import { describe, expect, it } from 'vitest'
import * as A from '@automerge/automerge'
import { engineSuite } from '../../crdt/tests/engine-suite.ts'
import { AutomergeDocHandle, automergeEngine } from '../src/index.ts'

describe('automergeEngine', () => {
  engineSuite<AutomergeDocHandle>({
    engine: automergeEngine,
    capabilities: {
      tiptap: false,
      cursors: false,
      undo: false,
      history: true,
      commentAnchors: true,
      sheet: false,
      code: false,
    },
    insert: (handle, index, text, origin) =>
      handle.change(doc => {
        if (typeof doc.body !== 'string') doc.body = ''
        A.splice(doc, ['body'], index, 0, text)
      }, origin),
    delete: (handle, index, length) => handle.change(doc => A.splice(doc, ['body'], index, length)),
    text: handle => String(handle.doc.body ?? ''),
  })

  it('uses the Automerge actor id as the awareness client id', () => {
    const handle = automergeEngine().create()
    expect(handle.awareness.clientId).toBe(A.getActorId(handle.doc))
    expect(handle).toBeInstanceOf(AutomergeDocHandle)
    handle.destroy()
  })

  it('keeps each map key in its own root key, so concurrent maps do not conflict', () => {
    const a = automergeEngine().create()
    const b = automergeEngine().create()
    a.map('dovetail:threads').set('t1', 'from a')
    b.map('dovetail:threads').set('t2', 'from b')
    a.applyUpdate(b.encodeUpdate())
    expect(
      a
        .map('dovetail:threads')
        .entries()
        .map(([key]) => key),
    ).toEqual(['t1', 't2'])
    expect(Object.keys(a.doc).sort()).toEqual(['dovetail:threads/t1', 'dovetail:threads/t2'])
  })
})

import { describe, expect, it } from 'vitest'
import { engineSuite } from '../../crdt/tests/engine-suite.ts'
import { LoroDocHandle, loroEngine } from '../src/index.ts'

describe('loroEngine', () => {
  engineSuite<LoroDocHandle>({
    engine: loroEngine,
    capabilities: {
      tiptap: true,
      cursors: true,
      undo: true,
      history: true,
      commentAnchors: true,
      sheet: false,
      code: false,
    },
    insert: (handle, index, text, origin) =>
      handle.transact(doc => doc.getText('body').insert(index, text), origin),
    delete: (handle, index, length) =>
      handle.transact(doc => doc.getText('body').delete(index, length)),
    text: handle => handle.doc.getText('body').toString(),
  })

  it('uses the Loro peer id as the awareness client id', () => {
    const handle = loroEngine().create()
    expect(handle.awareness.clientId).toBe(handle.doc.peerIdStr)
    expect(handle).toBeInstanceOf(LoroDocHandle)
    handle.destroy()
  })
})

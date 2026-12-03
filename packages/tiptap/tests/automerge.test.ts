import { describe, expect, it } from 'vitest'
import { CapabilityError } from '@dovetail-ts/crdt'
import { automergeEngine } from '@dovetail-ts/crdt-automerge'
import { createDovetail } from '../src/index.ts'
import { loroBinding } from '../src/loro.ts'

// `@automerge/prosemirror` makes its own ProseMirror schema, so it cannot edit the schema of a
// Tiptap editor (ADR 0012e). Automerge has no Tiptap binding.
describe('automerge', () => {
  it('has no Tiptap binding, so createDovetail gives a CapabilityError', () => {
    const handle = automergeEngine().create()
    const binding = { ...loroBinding, engine: 'automerge' }
    expect(handle.engine.capabilities).toMatchObject({ tiptap: false, cursors: false, undo: false })
    expect(() =>
      createDovetail({ handle, binding, user: { id: 'u1', name: 'Ann', color: '#ff0000' } }),
    ).toThrow(CapabilityError)
    expect(() =>
      createDovetail({ handle, binding, user: { id: 'u1', name: 'Ann', color: '#ff0000' } }),
    ).toThrow('The "automerge" engine does not support "tiptap".')
    handle.destroy()
  })
})

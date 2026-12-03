// The Yjs binding. It uses the Tiptap extensions on `@tiptap/y-tiptap` (ADR 0011c).
import type { AnyExtension } from '@tiptap/core'
import Collaboration from '@tiptap/extension-collaboration'
import CollaborationCaret from '@tiptap/extension-collaboration-caret'
import type { EditorState } from '@tiptap/pm/state'
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  yXmlFragmentToProseMirrorRootNode,
  ySyncPluginKey,
} from '@tiptap/y-tiptap'
import * as Y from 'yjs'
import { YjsDocHandle } from '@dovetail-ts/crdt-yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import type { EditorBinding } from './binding'

function yjsHandle(handle: DocHandle): YjsDocHandle {
  if (handle instanceof YjsDocHandle) return handle
  throw new Error(`The yjs binding needs a document of @dovetail-ts/crdt-yjs.`)
}

/** The Yjs state of the editor, or null before the first render. */
function syncState(state: EditorState) {
  const sync = ySyncPluginKey.getState(state)
  return sync?.binding ? { doc: sync.doc, type: sync.type, mapping: sync.binding.mapping } : null
}

/** The binding of `@dovetail-ts/crdt-yjs` documents. */
export const yjsBinding: EditorBinding = {
  engine: 'yjs',

  extensions({ handle, field, user, cursors }) {
    const { doc, yAwareness } = yjsHandle(handle)
    const extensions: AnyExtension[] = [Collaboration.configure({ document: doc, field })]
    if (cursors) {
      extensions.push(
        CollaborationCaret.configure({ provider: { awareness: yAwareness }, user: { ...user } }),
      )
    }
    return extensions
  },

  anchor(state, pos) {
    const sync = syncState(state)
    if (!sync) throw new Error('The editor has no Yjs content yet.')
    const { type, mapping } = sync
    return Y.relativePositionToJSON(absolutePositionToRelativePosition(pos, type, mapping))
  },

  resolve(state, anchor) {
    const sync = syncState(state)
    if (!sync) return null
    const { doc, type, mapping } = sync
    const position = Y.createRelativePositionFromJSON(anchor)
    return relativePositionToAbsolutePosition(doc, type, position, mapping)
  },

  content(handle, field, schema) {
    const fragment = yjsHandle(handle).doc.getXmlFragment(field)
    return yXmlFragmentToProseMirrorRootNode(fragment, schema).toJSON()
  },

  isRemote(transaction) {
    return transaction.getMeta(ySyncPluginKey)?.isChangeOrigin === true
  },
}

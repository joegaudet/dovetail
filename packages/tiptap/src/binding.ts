import type { AnyExtension, JSONContent } from '@tiptap/core'
import type { Schema } from '@tiptap/pm/model'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import type { DocHandle, JsonValue } from '@dovetail-ts/crdt'

/** The user of an editor: the id for threads and activity, the name and color for carets. */
export interface DovetailUser {
  id: string
  name: string
  /**
   * A `#rrggbb` color. The Loro carets also take `#rgb`, `#rgba` and `#rrggbbaa`, and show gray
   * for another value. The Yjs carets take only `#rrggbb`, and show no color for another value.
   */
  color: string
}

/**
 * The ProseMirror binding of one engine. The Dovetail extension uses it, so the extension works
 * with each engine that has a binding. An engine package does not need Tiptap: the bindings
 * are in this package.
 */
export interface EditorBinding {
  /** The name of the engine of the binding, as `DocEngine.name`. */
  readonly engine: string
  /**
   * The Tiptap extensions that keep the content in the document, with per-user undo (the
   * `undo` and `redo` commands), and the remote carets when `cursors` is true.
   */
  extensions(options: {
    handle: DocHandle
    field: string
    user: DovetailUser
    cursors: boolean
  }): AnyExtension[]
  /** An anchor at `pos` that follows edits. It is JSON, so it can go in a shared map. */
  anchor(state: EditorState, pos: number): JsonValue
  /** The position of an anchor now, or null when the editor cannot find it. */
  resolve(state: EditorState, anchor: JsonValue): number | null
  /** The content of the field of a document (a version), as Tiptap JSON. */
  content(handle: DocHandle, field: string, schema: Schema): JSONContent
  /** True when a transaction applies a change from the document (a peer, or undo). */
  isRemote(transaction: Transaction): boolean
}

// The Yjs check of the adapters that support the Yjs engine only (ADR 0002).
import * as Y from 'yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import type { YjsDocHandle } from '@dovetail-ts/crdt-yjs'
import { EngineError } from './engine-error'

/** Gives the handle as a Yjs handle, or throws an `EngineError`. */
export function requireYjs(handle: DocHandle, adapter: string): YjsDocHandle {
  if (isYjs(handle)) return handle
  throw new EngineError(adapter, handle.engine.name)
}

function isYjs(handle: DocHandle): handle is YjsDocHandle {
  return (
    handle.engine.name === 'yjs' &&
    'doc' in handle &&
    handle.doc instanceof Y.Doc &&
    'yAwareness' in handle
  )
}

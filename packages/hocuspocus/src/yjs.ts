// The Yjs check of the adapters that support the Yjs engine only (ADR 0002).
import * as Y from 'yjs'
import type { DocHandle } from '@dovetail-ts/crdt'
import type { YjsDocHandle } from '@dovetail-ts/crdt-yjs'

/** The error for a document of an engine that the adapter does not support. */
export class EngineError extends Error {
  constructor(
    readonly adapter: string,
    readonly engine: string,
  ) {
    super(
      `The ${adapter} adapter supports the Yjs engine only. ` +
        `This document uses the "${engine}" engine.`,
    )
    this.name = 'EngineError'
  }
}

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

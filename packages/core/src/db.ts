// The IndexedDB database of Dovetail: the write queue, its dead letters, the doc updates that
// wait for the server (ADR 0005), and the last snapshot of each document.
import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import type { JsonApiError, Resource, StoreOp } from '@dovetail-ts/protocol'

/** A write in the queue. */
export interface QueuedWrite {
  /** The id of the write. It is also the id of the `write` message, so the server can see a resend. */
  id: string
  /** The order of the writes. */
  seq: number
  room: string
  op: StoreOp
  /** The ids of the earlier writes that this write waits for. */
  dependsOn: string[]
  /** The number of sends that failed with a network error. */
  attempts: number
  /**
   * The store state of each record of the write (by `type:id`) before the write, or null when
   * the store did not have it. After a reload, a rollback goes back to it.
   */
  base?: Record<string, Resource | null>
}

/** A write that the server rejected with a 4xx status. The UI can retry or discard it. */
export interface DeadLetter extends QueuedWrite {
  status: number
  errors: JsonApiError[]
}

/** One update of a CRDT document. */
export interface StoredDocUpdate {
  room: string
  doc: string
  update: Uint8Array
}

/** The last snapshot of a CRDT document. Its key is `[room, doc]`. */
export interface StoredDocSnapshot {
  room: string
  doc: string
  snapshot: Uint8Array
}

export interface DovetailSchema extends DBSchema {
  writes: { key: string; value: QueuedWrite; indexes: { seq: number } }
  dead: { key: string; value: DeadLetter; indexes: { seq: number } }
  docs: { key: number; value: StoredDocUpdate; indexes: { doc: [string, string] } }
  snapshots: { key: [string, string]; value: StoredDocSnapshot }
}

export type DovetailDB = IDBPDatabase<DovetailSchema>

/** Opens (and makes, the first time) the Dovetail database `name`. */
export function openDovetailDB(name = 'dovetail'): Promise<DovetailDB> {
  return openDB<DovetailSchema>(name, 2, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('writes', { keyPath: 'id' }).createIndex('seq', 'seq')
        db.createObjectStore('dead', { keyPath: 'id' }).createIndex('seq', 'seq')
        db.createObjectStore('docs', { autoIncrement: true }).createIndex('doc', ['room', 'doc'])
      }
      if (oldVersion < 2) db.createObjectStore('snapshots', { keyPath: ['room', 'doc'] })
    },
    // No `blocking` handler: a close here would make the next queued write of this tab fail.
    // A tab of a newer version waits until the tabs of the old version reload or close.
  })
}

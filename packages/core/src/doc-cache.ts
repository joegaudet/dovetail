// The local cache of CRDT documents (ADR 0030). It is a database of its own, so the database of
// the write queue keeps its version, and a host can delete the cache and keep the queued writes.
import { openDB } from 'idb'
import type { DBSchema, IDBPDatabase } from 'idb'
import type { DocCache } from '@dovetail-ts/crdt'

/** The last snapshot of a CRDT document. Its key is `[room, doc]`. */
export interface StoredDocSnapshot {
  room: string
  doc: string
  snapshot: Uint8Array
}

export interface DocCacheSchema extends DBSchema {
  snapshots: { key: [string, string]; value: StoredDocSnapshot }
}

export type DocCacheDB = IDBPDatabase<DocCacheSchema>

/** Opens (and makes, the first time) the cache database `name`. */
export function openDocCacheDB(name = 'dovetail-cache'): Promise<DocCacheDB> {
  return openDB<DocCacheSchema>(name, 1, {
    upgrade(db) {
      db.createObjectStore('snapshots', { keyPath: ['room', 'doc'] })
    },
  })
}

/**
 * A DocCache on IndexedDB. Each tab can save a snapshot. The last save wins, and each snapshot
 * is a full state, so no content is lost.
 */
export class IndexedDBDocCache implements DocCache {
  readonly #db: DocCacheDB | Promise<DocCacheDB>

  constructor(db: DocCacheDB | Promise<DocCacheDB>) {
    this.#db = db
  }

  async load(room: string, doc: string): Promise<Uint8Array | undefined> {
    return (await (await this.#db).get('snapshots', [room, doc]))?.snapshot
  }

  async save(room: string, doc: string, snapshot: Uint8Array): Promise<void> {
    await (await this.#db).put('snapshots', { room, doc, snapshot: snapshot.slice() })
  }
}

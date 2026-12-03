import type { DocKey, DocStorage } from '@dovetail-ts/crdt'
import type { DovetailDB } from './db'

/**
 * A DocStorage on IndexedDB, in the same database as the write queue. The doc updates that a
 * client makes offline stay after a reload, until the server has them. It takes the database or
 * a promise of it, so a host can make it (and a `DocSession` on it) before the database opens.
 */
export class IndexedDBDocStorage implements DocStorage {
  readonly #db: DovetailDB | Promise<DovetailDB>

  constructor(db: DovetailDB | Promise<DovetailDB>) {
    this.#db = db
  }

  async append(room: string, doc: string, update: Uint8Array): Promise<void> {
    await (await this.#db).add('docs', { room, doc, update: update.slice() })
  }

  async load(room: string, doc: string): Promise<Uint8Array[]> {
    // The index gives equal keys in the order of the primary key: the order of `append`.
    const rows = await (await this.#db).getAllFromIndex('docs', 'doc', [room, doc])
    return rows.map(row => row.update)
  }

  async clear(room: string, doc: string): Promise<void> {
    const tx = (await this.#db).transaction('docs', 'readwrite')
    const keys = await tx.store.index('doc').getAllKeys([room, doc])
    await Promise.all([...keys.map(key => tx.store.delete(key)), tx.done])
  }

  async docs(): Promise<DocKey[]> {
    const keys = new Map<string, DocKey>()
    for (const { room, doc } of await (await this.#db).getAll('docs')) {
      keys.set(JSON.stringify([room, doc]), { room, doc })
    }
    return [...keys.values()]
  }
}

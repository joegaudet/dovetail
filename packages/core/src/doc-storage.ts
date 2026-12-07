import type { DocCache, DocKey, DocStorage } from '@dovetail-ts/crdt'
import type { DovetailDB } from './db'

/**
 * A DocStorage on IndexedDB, in the same database as the write queue. The doc updates that a
 * client makes offline stay after a reload, until the server has them. It takes the database or
 * a promise of it, so a host can make it (and a `DocSession` on it) before the database opens.
 *
 * All tabs share the rows. So `clear` removes only the rows that this storage loaded or
 * appended: the rows that its doc session sent. A row of another tab that came later stays.
 */
export class IndexedDBDocStorage implements DocStorage {
  readonly #db: DovetailDB | Promise<DovetailDB>
  /** The primary keys of the rows that this storage loaded or appended, by document. */
  readonly #seen = new Map<string, Set<number>>()

  constructor(db: DovetailDB | Promise<DovetailDB>) {
    this.#db = db
  }

  async append(room: string, doc: string, update: Uint8Array): Promise<void> {
    const key = await (await this.#db).add('docs', { room, doc, update: update.slice() })
    this.#keys(room, doc).add(key)
  }

  async load(room: string, doc: string): Promise<Uint8Array[]> {
    const index = (await this.#db).transaction('docs').store.index('doc')
    // The index gives equal keys in the order of the primary key: the order of `append`.
    const [keys, rows] = await Promise.all([
      index.getAllKeys([room, doc]),
      index.getAll([room, doc]),
    ])
    const seen = this.#keys(room, doc)
    for (const key of keys) seen.add(key)
    return rows.map(row => row.update)
  }

  async clear(room: string, doc: string): Promise<void> {
    const keys = [...this.#keys(room, doc)]
    this.#seen.delete(JSON.stringify([room, doc]))
    const tx = (await this.#db).transaction('docs', 'readwrite')
    await Promise.all([...keys.map(key => tx.store.delete(key)), tx.done])
  }

  #keys(room: string, doc: string): Set<number> {
    const id = JSON.stringify([room, doc])
    let keys = this.#seen.get(id)
    if (!keys) this.#seen.set(id, (keys = new Set()))
    return keys
  }

  async docs(): Promise<DocKey[]> {
    const keys = new Map<string, DocKey>()
    for (const { room, doc } of await (await this.#db).getAll('docs')) {
      keys.set(JSON.stringify([room, doc]), { room, doc })
    }
    return [...keys.values()]
  }
}

/**
 * A DocCache on IndexedDB, in the same database as the write queue. Each tab can save a
 * snapshot. The last save wins, and each snapshot is a full state, so no content is lost.
 */
export class IndexedDBDocCache implements DocCache {
  readonly #db: DovetailDB | Promise<DovetailDB>

  constructor(db: DovetailDB | Promise<DovetailDB>) {
    this.#db = db
  }

  async load(room: string, doc: string): Promise<Uint8Array | undefined> {
    return (await (await this.#db).get('snapshots', [room, doc]))?.snapshot
  }

  async save(room: string, doc: string, snapshot: Uint8Array): Promise<void> {
    await (await this.#db).put('snapshots', { room, doc, snapshot: snapshot.slice() })
  }
}

// DocStorage: where the doc updates made offline wait until the client is online again
// (plan M3). The offline queue (M2) implements it on the same IndexedDB database as the
// write queue. The doc sync (M3) uses only this interface.

/** A document in a room. */
export interface DocKey {
  room: string
  doc: string
}

/** The updates of each document that the server does not have yet. */
export interface DocStorage {
  /** Adds an update at the end of the updates of the document. */
  append(room: string, doc: string, update: Uint8Array): Promise<void>
  /** The updates of the document, in the order of `append`. */
  load(room: string, doc: string): Promise<Uint8Array[]>
  /**
   * Removes the updates of the document, when the server has them. A storage that tabs share
   * removes only the updates that it loaded or appended, so an update of another tab stays.
   */
  clear(room: string, doc: string): Promise<void>
  /** The documents that have updates. */
  docs(): Promise<DocKey[]>
}

/** A DocStorage in memory, for tests and for hosts with no IndexedDB. */
export class MemoryDocStorage implements DocStorage {
  #updates = new Map<string, { key: DocKey; updates: Uint8Array[] }>()

  async append(room: string, doc: string, update: Uint8Array): Promise<void> {
    const id = JSON.stringify([room, doc])
    const entry = this.#updates.get(id) ?? { key: { room, doc }, updates: [] }
    entry.updates.push(update.slice())
    this.#updates.set(id, entry)
  }

  async load(room: string, doc: string): Promise<Uint8Array[]> {
    return (this.#updates.get(JSON.stringify([room, doc]))?.updates ?? []).map(u => u.slice())
  }

  async clear(room: string, doc: string): Promise<void> {
    this.#updates.delete(JSON.stringify([room, doc]))
  }

  async docs(): Promise<DocKey[]> {
    return [...this.#updates.values()].map(entry => ({ ...entry.key }))
  }
}

/**
 * The last snapshot of each document (`DocHandle.snapshot()`). A doc session applies it before
 * the sync, so the content shows at once, also offline. It is a cache: a lost snapshot only
 * makes the first sync longer.
 */
export interface DocCache {
  /** The snapshot of the document, or undefined when the cache has none. */
  load(room: string, doc: string): Promise<Uint8Array | undefined>
  /** Replaces the snapshot of the document. */
  save(room: string, doc: string, snapshot: Uint8Array): Promise<void>
}

/** A DocCache in memory, for tests and for hosts with no IndexedDB. */
export class MemoryDocCache implements DocCache {
  #snapshots = new Map<string, Uint8Array>()

  async load(room: string, doc: string): Promise<Uint8Array | undefined> {
    return this.#snapshots.get(JSON.stringify([room, doc]))?.slice()
  }

  async save(room: string, doc: string, snapshot: Uint8Array): Promise<void> {
    this.#snapshots.set(JSON.stringify([room, doc]), snapshot.slice())
  }
}

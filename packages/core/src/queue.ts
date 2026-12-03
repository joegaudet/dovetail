// The offline write queue (ADR 0005). It keeps the writes in IndexedDB, so they stay after a
// reload. The sync client drains it in the leader tab.
import type { JsonApiError, StoreOp } from '@dovetail-ts/protocol'
import type { DeadLetter, DovetailDB, QueuedWrite } from './db'
import { keyOf, refsOf, referencesOf, remapOp } from './ledger'

/** The writes in IndexedDB, in order, with their dependencies and the dead letters. */
export class WriteQueue {
  readonly #db: DovetailDB

  constructor(db: DovetailDB) {
    this.#db = db
  }

  /**
   * Adds a write at the end. It depends on each earlier write (also a dead letter) that changes
   * a record that this write changes or points to, for example the create of a temporary id.
   */
  async add(write: { id: string; room: string; op: StoreOp }): Promise<QueuedWrite> {
    const tx = this.#db.transaction(['writes', 'dead'], 'readwrite')
    const earlier = [
      ...(await tx.objectStore('writes').getAll()),
      ...(await tx.objectStore('dead').getAll()),
    ]
    const uses = new Set(referencesOf(write.op).map(keyOf))
    const dependsOn = earlier
      .filter(w => refsOf(w.op).some(ref => uses.has(keyOf(ref))))
      .sort((a, b) => a.seq - b.seq)
      .map(w => w.id)
    const seq = Math.max(0, ...earlier.map(w => w.seq)) + 1
    const queued: QueuedWrite = { ...write, seq, dependsOn, attempts: 0 }
    await tx.objectStore('writes').put(queued)
    await tx.done
    return queued
  }

  /** The writes, in order. */
  async writes(): Promise<QueuedWrite[]> {
    return this.#db.getAllFromIndex('writes', 'seq')
  }

  /** The dead letters, in order. */
  async deadLetters(): Promise<DeadLetter[]> {
    return this.#db.getAllFromIndex('dead', 'seq')
  }

  /** The first write whose dependencies are all done. */
  async next(): Promise<QueuedWrite | undefined> {
    const writes = await this.writes()
    const waiting = new Set([...writes, ...(await this.deadLetters())].map(w => w.id))
    return writes.find(w => w.dependsOn.every(id => !waiting.has(id)))
  }

  /** Removes a write that the server accepted. */
  async remove(id: string): Promise<void> {
    await this.#db.delete('writes', id)
  }

  /** Counts a send of the write that failed with a network error. */
  async attempted(id: string): Promise<void> {
    const tx = this.#db.transaction('writes', 'readwrite')
    const write = await tx.store.get(id)
    if (write) await tx.store.put({ ...write, attempts: write.attempts + 1 })
    await tx.done
  }

  /** Moves a rejected write to the dead letters. */
  async deadLetter(id: string, status: number, errors: JsonApiError[]): Promise<void> {
    const tx = this.#db.transaction(['writes', 'dead'], 'readwrite')
    const write = await tx.objectStore('writes').get(id)
    if (write) {
      await tx.objectStore('writes').delete(id)
      await tx.objectStore('dead').put({ ...write, status, errors })
    }
    await tx.done
  }

  /** Moves a dead letter back to the writes. Returns it, or undefined. */
  async retry(id: string): Promise<QueuedWrite | undefined> {
    const tx = this.#db.transaction(['writes', 'dead'], 'readwrite')
    const dead = await tx.objectStore('dead').get(id)
    let write: QueuedWrite | undefined
    if (dead) {
      const { status: _status, errors: _errors, ...rest } = dead
      write = { ...rest, attempts: 0 }
      await tx.objectStore('dead').delete(id)
      await tx.objectStore('writes').put(write)
    }
    await tx.done
    return write
  }

  /**
   * Removes a dead letter and each write that depends on it, at any depth: they cannot succeed
   * without it. Returns the ids that it removed, in order.
   */
  async discard(id: string): Promise<string[]> {
    const tx = this.#db.transaction(['writes', 'dead'], 'readwrite')
    const all = [
      ...(await tx.objectStore('writes').getAll()),
      ...(await tx.objectStore('dead').getAll()),
    ]
    const gone = new Set<string>()
    if (all.some(w => w.id === id)) gone.add(id)
    for (const write of all.sort((a, b) => a.seq - b.seq)) {
      if (write.dependsOn.some(dep => gone.has(dep))) gone.add(write.id)
    }
    for (const write of all) {
      if (!gone.has(write.id)) continue
      await tx.objectStore('writes').delete(write.id)
      await tx.objectStore('dead').delete(write.id)
    }
    await tx.done
    return all.filter(w => gone.has(w.id)).map(w => w.id)
  }

  /** Changes each temporary id in the queued writes and dead letters to its server id. */
  async remap(map: ReadonlyMap<string, string>): Promise<void> {
    if (map.size === 0) return
    const tx = this.#db.transaction(['writes', 'dead'], 'readwrite')
    for (const name of ['writes', 'dead'] as const) {
      const store = tx.objectStore(name)
      for (const write of await store.getAll())
        await store.put({ ...write, op: remapOp(write.op, map) })
    }
    await tx.done
  }
}

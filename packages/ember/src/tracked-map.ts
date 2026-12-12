// A tracked wrapper of a shared map of a CRDT document. The core has no framework code
// (ADR 0011), so this copies each change of the map, local or remote, into a tracked field.
import { tracked } from '@glimmer/tracking'
import type { JsonValue, SharedMap } from '@dovetail-ts/crdt'

/**
 * A `SharedMap` that a template can read: each read is tracked, and each change of the map
 * (here or from a peer) renders the reads again. Call `destroy()` at the end.
 */
export class TrackedSharedMap {
  readonly map: SharedMap
  // shortcut: one revision for the whole map, so a change renders each read again. Track each
  // key when a large grid renders too often.
  @tracked private revision = 0
  readonly #stop: () => void

  constructor(map: SharedMap) {
    this.map = map
    this.#stop = map.onChange(() => this.revision++)
  }

  get(key: string): JsonValue | undefined {
    void this.revision
    return this.map.get(key)
  }

  has(key: string): boolean {
    return this.get(key) !== undefined
  }

  entries(): [string, JsonValue][] {
    void this.revision
    return this.map.entries()
  }

  keys(): string[] {
    return this.entries().map(([key]) => key)
  }

  get size(): number {
    return this.entries().length
  }

  /** Sets a value. `origin` goes to the listeners of the map (for example an undo scope). */
  set(key: string, value: JsonValue, origin?: unknown): void {
    this.map.set(key, value, origin)
  }

  delete(key: string, origin?: unknown): void {
    this.map.delete(key, origin)
  }

  /** Calls `listener` at each change of the map, so this wrapper is a `SharedMap` too. */
  onChange(listener: (keys: string[], origin: unknown) => void): () => void {
    return this.map.onChange(listener)
  }

  /** Stops the tracking. The map and its document stay. */
  destroy(): void {
    this.#stop()
  }
}

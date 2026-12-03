// The Loro DocEngine (ADR 0002, ADR 0012e). Versions use the native history of Loro (frontiers),
// and comment anchors use Loro cursors.
import { Cursor, LoroDoc, UndoManager, VersionVector } from 'loro-crdt'
import type { Frontiers, LoroEventBatch } from 'loro-crdt'
import type {
  AwarenessChange,
  DocAwareness,
  DocEngine,
  DocHandle,
  DocVersions,
  EngineCapabilities,
  JsonObject,
  JsonValue,
  SharedMap,
  UndoScope,
  Version,
} from '@dovetail-ts/crdt'

export interface LoroEngineOptions {
  /** The clock of the version dates. The default is `Date.now`. */
  now?: () => number
}

/** Makes the Loro engine. */
export function loroEngine(options: LoroEngineOptions = {}): LoroEngine {
  return new LoroEngine(options.now ?? Date.now)
}

/** The prefix of the commit origins of the shared maps. Undo scopes do not track them. */
const MAP_ORIGIN = 'dovetail:'

export class LoroEngine implements DocEngine {
  readonly name = 'loro'
  readonly capabilities: EngineCapabilities = {
    tiptap: true,
    cursors: true,
    undo: true,
    history: true,
    commentAnchors: true,
  }

  constructor(readonly now: () => number) {}

  create(): LoroDocHandle {
    return new LoroDocHandle(this, new LoroDoc())
  }

  load(snapshot: Uint8Array): LoroDocHandle {
    const handle = this.create()
    handle.doc.import(snapshot)
    return handle
  }
}

/** A Loro document. `doc` is for the Loro bindings (Tiptap). */
export class LoroDocHandle implements DocHandle {
  readonly awareness: DocAwareness
  readonly versions: DocVersions
  #listeners = new Set<(update: Uint8Array, origin: unknown) => void>()
  #origin: unknown = undefined
  // Loro can send the events of a change after the call that made it (an import in the callback
  // of another document). So the events find their origin from the last commit and import.
  #commit = { tag: '', origin: undefined as unknown, count: 0 }
  #imported: unknown = undefined
  #stop: () => void

  constructor(
    readonly engine: LoroEngine,
    readonly doc: LoroDoc,
  ) {
    this.awareness = new JsonAwareness(doc.peerIdStr)
    this.versions = new LoroVersions(this)
    this.#stop = doc.subscribeLocalUpdates(update => this.#emit(update, this.#origin))
  }

  /** Runs `change` on the document, and commits it as one change with `origin`. */
  transact(change: (doc: LoroDoc) => void, origin?: unknown, loroOrigin?: string): void {
    const previous = this.#origin
    this.#origin = origin
    const tag = `${loroOrigin ?? 'change'}#${++this.#commit.count}`
    this.#commit = { ...this.#commit, tag, origin }
    try {
      change(this.doc)
      this.doc.commit({ origin: tag })
    } finally {
      this.#origin = previous
    }
  }

  applyUpdate(update: Uint8Array, origin?: unknown): void {
    const previous = this.#origin
    this.#origin = origin
    this.#imported = origin
    try {
      this.doc.import(update)
    } finally {
      this.#origin = previous
    }
    this.#emit(update, origin)
  }

  encodeStateVector(): Uint8Array {
    return this.doc.oplogVersion().encode()
  }

  encodeUpdate(stateVector?: Uint8Array): Uint8Array {
    const from = stateVector ? VersionVector.decode(stateVector) : undefined
    return this.doc.export({ mode: 'update', from })
  }

  snapshot(): Uint8Array {
    return this.doc.export({ mode: 'snapshot' })
  }

  onUpdate(listener: (update: Uint8Array, origin: unknown) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  map(name: string): SharedMap {
    const map = this.doc.getMap(name)
    const write = (change: () => void, origin: unknown) =>
      this.transact(change, origin, `${MAP_ORIGIN}${name}`)
    return {
      get: key => map.get(key) as JsonValue | undefined,
      set: (key, value, origin) => write(() => map.set(key, value), origin),
      delete: (key, origin) => write(() => map.delete(key), origin),
      entries: () => map.entries() as [string, JsonValue][],
      onChange: listener =>
        map.subscribe(batch => {
          const keys = batch.events.flatMap(event =>
            event.diff.type === 'map' ? Object.keys(event.diff.updated) : [],
          )
          listener(keys, this.originOf(batch))
        }),
    }
  }

  /** The origin of the change of a Loro event: the `origin` of `transact` or `applyUpdate`. */
  originOf(batch: LoroEventBatch): unknown {
    if (batch.by === 'import') return this.#imported
    return batch.origin === this.#commit.tag ? this.#commit.origin : undefined
  }

  /**
   * Undo of the local changes. Loro tracks all local changes of this peer and never the merged
   * changes of peers, so one document of one user gives per-user undo. It cannot filter the
   * local changes by `origin`. It does not track the shared maps.
   */
  undoScope(_origin: unknown): UndoScope {
    const manager = new UndoManager(this.doc, { excludeOriginPrefixes: [MAP_ORIGIN] })
    return {
      undo: () => manager.undo(),
      redo: () => manager.redo(),
      get canUndo() {
        return manager.canUndo()
      },
      get canRedo() {
        return manager.canRedo()
      },
      destroy: () => manager.free(),
    }
  }

  /** A position in the text `field`. */
  relativePosition(field: string, index: number): Uint8Array {
    const cursor = this.doc.getText(field).getCursor(index)
    if (!cursor) throw new Error(`No position ${index} in the text "${field}".`)
    return cursor.encode()
  }

  absolutePosition(position: Uint8Array): number | null {
    return this.doc.getCursorPos(Cursor.decode(position))?.offset ?? null
  }

  destroy(): void {
    this.#stop()
    this.#listeners.clear()
    this.awareness.setLocalState(null)
  }

  #emit(update: Uint8Array, origin: unknown): void {
    for (const listener of this.#listeners) listener(update, origin)
  }
}

/** The awareness of the protocol: a JSON state for each client id. */
export class JsonAwareness implements DocAwareness {
  #states = new Map<string, JsonObject>()
  #listeners = new Set<(change: AwarenessChange) => void>()

  constructor(readonly clientId: string) {
    this.#states.set(clientId, {})
  }

  getLocalState(): JsonObject | null {
    return this.#states.get(this.clientId) ?? null
  }

  setLocalState(state: JsonObject | null): void {
    this.#set(this.clientId, state, true)
  }

  setLocalStateField(field: string, value: JsonValue): void {
    const state = this.getLocalState()
    if (state) this.setLocalState({ ...state, [field]: value })
  }

  getStates(): Map<string, JsonObject> {
    return new Map(this.#states)
  }

  applyRemoteState(clientId: string, state: JsonObject | null): void {
    this.#set(clientId, state, false)
  }

  onChange(listener: (change: AwarenessChange) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #set(clientId: string, state: JsonObject | null, local: boolean): void {
    const old = this.#states.get(clientId)
    const change: AwarenessChange = { added: [], updated: [], removed: [], local }
    if (state === null) {
      if (!old) return
      this.#states.delete(clientId)
      change.removed.push(clientId)
    } else {
      if (local && old && JSON.stringify(old) === JSON.stringify(state)) return
      this.#states.set(clientId, state)
      ;(old ? change.updated : change.added).push(clientId)
    }
    for (const listener of this.#listeners) listener(change)
  }
}

type Stored = Version & { frontiers: Frontiers }

/** The versions of a Loro document: the frontiers of each version, in `dovetail:versions`. */
class LoroVersions implements DocVersions {
  constructor(readonly handle: LoroDocHandle) {}

  get #map(): SharedMap {
    return this.handle.map('dovetail:versions')
  }

  list(): Version[] {
    return this.#map
      .entries()
      .map(([, value]) => {
        const { id, name, createdAt, by } = value as unknown as Stored
        return { id, name, createdAt, by }
      })
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  }

  create(options: { name?: string; by?: string | null } = {}): Version {
    const { doc, engine } = this.handle
    doc.commit()
    const count = this.#map.entries().length
    const version: Version = {
      id: `${doc.peerIdStr}-${count}`,
      name: options.name ?? `Version ${count + 1}`,
      createdAt: new Date(engine.now()).toISOString(),
      by: options.by ?? null,
    }
    this.#map.set(version.id, { ...version, frontiers: doc.frontiers() })
    return version
  }

  open(id: string): DocHandle {
    return new LoroDocHandle(this.handle.engine, this.handle.doc.forkAt(this.#frontiers(id)))
  }

  restore(id: string, origin?: unknown): void {
    const { doc } = this.handle
    doc.commit()
    // The diff back to the version, without the `dovetail:` maps: threads and versions stay.
    // They hold JSON values only, so no child container of them is in the diff.
    const diff = doc
      .diff(doc.frontiers(), this.#frontiers(id), false)
      .filter(([container]) => !container.startsWith(`cid:root-${MAP_ORIGIN}`))
    this.handle.transact(() => doc.applyDiff(diff), origin)
  }

  onChange(listener: () => void): () => void {
    return this.#map.onChange(() => listener())
  }

  #frontiers(id: string): Frontiers {
    const stored = this.#map.get(id) as unknown as Stored | undefined
    if (!stored) throw new Error(`No version "${id}" in this document.`)
    return stored.frontiers
  }
}

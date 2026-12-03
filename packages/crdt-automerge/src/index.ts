// The Automerge DocEngine (ADR 0002, ADR 0012e). Versions use the native history of Automerge
// (heads), and comment anchors use Automerge cursors. There is no Tiptap binding and no undo.
import * as A from '@automerge/automerge'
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
  Version,
} from '@dovetail-ts/crdt'

/** The root of an Automerge document of Dovetail. */
export type AutomergeRoot = Record<string, unknown>

export interface AutomergeEngineOptions {
  /** The clock of the version dates. The default is `Date.now`. */
  now?: () => number
}

/** Makes the Automerge engine. */
export function automergeEngine(options: AutomergeEngineOptions = {}): AutomergeEngine {
  return new AutomergeEngine(options.now ?? Date.now)
}

export class AutomergeEngine implements DocEngine {
  readonly name = 'automerge'
  readonly capabilities: EngineCapabilities = {
    tiptap: false,
    cursors: false,
    undo: false,
    history: true,
    commentAnchors: true,
  }

  constructor(readonly now: () => number) {}

  create(): AutomergeDocHandle {
    return new AutomergeDocHandle(this, A.init<AutomergeRoot>())
  }

  load(snapshot: Uint8Array): AutomergeDocHandle {
    return new AutomergeDocHandle(this, A.loadIncremental(A.init<AutomergeRoot>(), snapshot))
  }
}

type Listener = (update: Uint8Array, origin: unknown) => void
type PatchListener = (patches: A.Patch[], origin: unknown) => void

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const encode = (value: JsonValue) => encoder.encode(JSON.stringify(value))
const decode = (bytes: Uint8Array): unknown => JSON.parse(decoder.decode(bytes))
// Automerge does not take an object of another document, so give it a copy.
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** An Automerge document. `doc` is the value now: each change makes a new value. */
export class AutomergeDocHandle implements DocHandle {
  readonly awareness: DocAwareness
  readonly versions: DocVersions
  #doc: A.Doc<AutomergeRoot>
  #listeners = new Set<Listener>()
  #patchListeners = new Set<PatchListener>()

  constructor(
    readonly engine: AutomergeEngine,
    doc: A.Doc<AutomergeRoot>,
  ) {
    this.#doc = doc
    this.awareness = new JsonAwareness(A.getActorId(doc))
    this.versions = new AutomergeVersions(this)
  }

  get doc(): A.Doc<AutomergeRoot> {
    return this.#doc
  }

  /** Changes the document with `change`, as one change with `origin`. */
  change(change: (doc: AutomergeRoot) => void, origin?: unknown): void {
    const before = A.getHeads(this.#doc)
    let patches: A.Patch[] = []
    this.#doc = A.change(this.#doc, { patchCallback: p => (patches = p) }, change)
    if (A.getHeads(this.#doc).join() === before.join()) return
    this.#changed(patches, A.saveSince(this.#doc, before), origin)
  }

  applyUpdate(update: Uint8Array, origin?: unknown): void {
    let patches: A.Patch[] = []
    this.#doc = A.loadIncremental(this.#doc, update, { patchCallback: p => (patches = p) })
    this.#changed(patches, update, origin)
  }

  encodeStateVector(): Uint8Array {
    return encode(A.getHeads(this.#doc))
  }

  encodeUpdate(stateVector?: Uint8Array): Uint8Array {
    const heads = stateVector ? decode(stateVector) : []
    if (!Array.isArray(heads)) throw new Error('This is not an Automerge state vector.')
    // A head that this document does not have is a change of the peer only. The changes after
    // the other heads hold all the changes that the peer does not have.
    const known = heads.filter(
      (head): head is string => typeof head === 'string' && A.hasHeads(this.#doc, [head]),
    )
    return A.saveSince(this.#doc, known)
  }

  snapshot(): Uint8Array {
    return A.save(this.#doc)
  }

  onUpdate(listener: Listener): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Calls `listener` with the Automerge patches of each change, local or merged. */
  onPatch(listener: PatchListener): () => void {
    this.#patchListeners.add(listener)
    return () => this.#patchListeners.delete(listener)
  }

  /**
   * A map in the root keys `${name}/${key}`. Two peers that make the same map object at the
   * same time conflict, and Automerge keeps one of the objects only. Root keys do not conflict.
   */
  map(name: string): SharedMap {
    const prefix = `${name}/`
    return {
      get: key => this.#doc[prefix + key] as JsonValue | undefined,
      set: (key, value, origin) =>
        this.change(doc => {
          doc[prefix + key] = copy(value)
        }, origin),
      delete: (key, origin) =>
        this.change(doc => {
          delete doc[prefix + key]
        }, origin),
      entries: () =>
        Object.entries(this.#doc)
          .filter(([key]) => key.startsWith(prefix))
          .map(([key, value]) => [key.slice(prefix.length), value as JsonValue]),
      onChange: listener =>
        this.onPatch((patches, origin) => {
          const keys = new Set(
            patches
              .map(patch => String(patch.path[0]))
              .filter(key => key.startsWith(prefix))
              .map(key => key.slice(prefix.length)),
          )
          if (keys.size > 0) listener([...keys], origin)
        }),
    }
  }

  /** A position in the text of the root key `field`. */
  relativePosition(field: string, index: number): Uint8Array {
    return encode({ field, cursor: A.getCursor(this.#doc, [field], index) })
  }

  absolutePosition(position: Uint8Array): number | null {
    const { field, cursor } = decode(position) as { field: string; cursor: A.Cursor }
    try {
      return A.getCursorPosition(this.#doc, [field], cursor)
    } catch {
      // The text of the cursor is gone.
      return null
    }
  }

  destroy(): void {
    this.#listeners.clear()
    this.#patchListeners.clear()
    this.awareness.setLocalState(null)
  }

  #changed(patches: A.Patch[], update: Uint8Array, origin: unknown): void {
    for (const listener of this.#patchListeners) listener(patches, origin)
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

type Stored = Version & { heads: A.Heads }

/** The versions of an Automerge document: the heads of each version, in `dovetail:versions`. */
class AutomergeVersions implements DocVersions {
  constructor(readonly handle: AutomergeDocHandle) {}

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
    const { doc, engine, awareness } = this.handle
    const count = this.#map.entries().length
    const version: Version = {
      id: `${awareness.clientId}-${count}`,
      name: options.name ?? `Version ${count + 1}`,
      createdAt: new Date(engine.now()).toISOString(),
      by: options.by ?? null,
    }
    this.#map.set(version.id, { ...version, heads: A.getHeads(doc) })
    return version
  }

  open(id: string): DocHandle {
    return new AutomergeDocHandle(this.handle.engine, A.clone(this.#view(id)))
  }

  restore(id: string, origin?: unknown): void {
    const old = this.#view(id)
    this.handle.change(doc => {
      const content = (key: string) => !key.startsWith('dovetail:')
      for (const key of Object.keys(doc).filter(content)) if (!(key in old)) delete doc[key]
      for (const [key, value] of Object.entries(old).filter(([key]) => content(key))) {
        if (typeof value === 'string' && typeof doc[key] === 'string') {
          A.updateSpans(doc, [key], A.spans(old, [key]))
        } else {
          doc[key] = copy(value)
        }
      }
    }, origin)
  }

  onChange(listener: () => void): () => void {
    return this.#map.onChange(() => listener())
  }

  #view(id: string): A.Doc<AutomergeRoot> {
    const stored = this.#map.get(id) as unknown as Stored | undefined
    if (!stored) throw new Error(`No version "${id}" in this document.`)
    return A.view(this.handle.doc, stored.heads)
  }
}

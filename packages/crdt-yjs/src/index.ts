// The Yjs DocEngine, the reference engine (ADR 0002). It has every capability.
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import type {
  AwarenessChange,
  DocAwareness,
  DocEngine,
  DocHandle,
  DocVersions,
  EngineCapabilities,
  JsonObject,
  JsonValue,
  ListDelta,
  SharedList,
  SharedMap,
  SharedText,
  TextDelta,
  UndoScope,
  Version,
} from '@dovetail-ts/crdt'

export interface YjsEngineOptions {
  /** The clock of the version dates. The default is `Date.now`. */
  now?: () => number
}

/** Makes the Yjs engine. */
export function yjsEngine(options: YjsEngineOptions = {}): YjsEngine {
  return new YjsEngine(options.now ?? Date.now)
}

export class YjsEngine implements DocEngine {
  readonly name = 'yjs'
  readonly capabilities: EngineCapabilities = {
    tiptap: true,
    cursors: true,
    undo: true,
    history: true,
    commentAnchors: true,
    sheet: true,
    code: true,
  }

  constructor(readonly now: () => number) {}

  create(): YjsDocHandle {
    return new YjsDocHandle(this, new Y.Doc())
  }

  load(snapshot: Uint8Array): YjsDocHandle {
    const handle = this.create()
    Y.applyUpdate(handle.doc, snapshot)
    return handle
  }
}

/**
 * A Yjs document. `doc` and `yAwareness` are for the Yjs bindings: the Tiptap carets, and the
 * CodeMirror binding, which uses `doc.getText(name)`, the `Y.Text` of `text(name)`.
 */
export class YjsDocHandle implements DocHandle {
  readonly awareness: DocAwareness
  readonly versions: DocVersions
  /** The y-protocols awareness of `doc`. Remote clients have negative ids. */
  readonly yAwareness: Awareness

  constructor(
    readonly engine: YjsEngine,
    readonly doc: Y.Doc,
  ) {
    this.yAwareness = new Awareness(doc)
    this.awareness = new YjsAwareness(this.yAwareness)
    this.versions = new YjsVersions(this)
  }

  applyUpdate(update: Uint8Array, origin?: unknown): void {
    Y.applyUpdate(this.doc, update, origin)
  }

  encodeStateVector(): Uint8Array {
    return Y.encodeStateVector(this.doc)
  }

  encodeUpdate(stateVector?: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc, stateVector)
  }

  snapshot(): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc)
  }

  onUpdate(listener: (update: Uint8Array, origin: unknown) => void): () => void {
    this.doc.on('update', listener)
    return () => this.doc.off('update', listener)
  }

  map(name: string): SharedMap {
    const map = this.doc.getMap<JsonValue>(name)
    const doc = this.doc
    return {
      get: key => map.get(key),
      set: (key, value, origin) => doc.transact(() => map.set(key, value), origin),
      delete: (key, origin) => doc.transact(() => map.delete(key), origin),
      entries: () => [...map.entries()],
      onChange(listener) {
        const observer = (event: Y.YMapEvent<JsonValue>) =>
          listener([...event.keysChanged], event.transaction.origin)
        map.observe(observer)
        return () => map.unobserve(observer)
      },
    }
  }

  list(name: string): SharedList {
    const array = this.doc.getArray<JsonValue>(name)
    const doc = this.doc
    return {
      get: index => array.get(index),
      toArray: () => array.toArray(),
      insert: (index, values, origin) => doc.transact(() => array.insert(index, values), origin),
      delete: (index, count, origin) => doc.transact(() => array.delete(index, count), origin),
      onChange(listener) {
        const observer = (event: Y.YArrayEvent<JsonValue>) =>
          listener(event.changes.delta as ListDelta, event.transaction.origin)
        array.observe(observer)
        return () => array.unobserve(observer)
      },
    }
  }

  text(name: string): SharedText {
    const text = this.doc.getText(name)
    const doc = this.doc
    return {
      toString: () => text.toString(),
      insert: (index, value, origin) => doc.transact(() => text.insert(index, value), origin),
      delete: (index, count, origin) => doc.transact(() => text.delete(index, count), origin),
      onChange(listener) {
        const observer = (event: Y.YTextEvent) =>
          listener(event.delta as TextDelta, event.transaction.origin)
        text.observe(observer)
        return () => text.unobserve(observer)
      },
    }
  }

  undoScope(origin: unknown): UndoScope {
    const manager = new Y.UndoManager(this.doc, { trackedOrigins: new Set([origin]) })
    return {
      undo: () => manager.undo() !== null,
      redo: () => manager.redo() !== null,
      get canUndo() {
        return manager.canUndo()
      },
      get canRedo() {
        return manager.canRedo()
      },
      destroy: () => manager.destroy(),
    }
  }

  relativePosition(field: string, index: number): Uint8Array {
    return Y.encodeRelativePosition(
      Y.createRelativePositionFromTypeIndex(this.doc.get(field), index),
    )
  }

  absolutePosition(position: Uint8Array): number | null {
    const absolute = Y.createAbsolutePositionFromRelativePosition(
      Y.decodeRelativePosition(position),
      this.doc,
    )
    return absolute?.index ?? null
  }

  destroy(): void {
    this.yAwareness.destroy()
    this.doc.destroy()
  }
}

const REMOTE = 'remote'

/** The protocol awareness (string ids, JSON states) on a y-protocols awareness (number ids). */
class YjsAwareness implements DocAwareness {
  readonly clientId: string
  #numbers = new Map<string, number>()
  #names = new Map<number, string>()

  constructor(readonly y: Awareness) {
    this.clientId = String(y.clientID)
  }

  getLocalState(): JsonObject | null {
    return this.y.getLocalState()
  }

  setLocalState(state: JsonObject | null): void {
    this.y.setLocalState(state)
  }

  setLocalStateField(field: string, value: JsonValue): void {
    this.y.setLocalStateField(field, value)
  }

  getStates(): Map<string, JsonObject> {
    return new Map([...this.y.getStates()].map(([id, state]) => [this.#name(id), state]))
  }

  applyRemoteState(clientId: string, state: JsonObject | null): void {
    let id = this.#numbers.get(clientId)
    if (id === undefined) {
      // Negative ids never match a Yjs client id, which is a positive number.
      id = -(this.#numbers.size + 1)
      this.#numbers.set(clientId, id)
      this.#names.set(id, clientId)
    }
    const had = this.y.states.has(id)
    const change = { added: [] as number[], updated: [] as number[], removed: [] as number[] }
    if (state === null) {
      if (!had) return
      this.y.states.delete(id)
      change.removed.push(id)
    } else {
      this.y.states.set(id, state)
      ;(had ? change.updated : change.added).push(id)
    }
    this.y.emit('change', [change, REMOTE])
    this.y.emit('update', [change, REMOTE])
  }

  onChange(listener: (change: AwarenessChange) => void): () => void {
    const observer = (
      change: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) =>
      listener({
        added: change.added.map(id => this.#name(id)),
        updated: change.updated.map(id => this.#name(id)),
        removed: change.removed.map(id => this.#name(id)),
        local: origin === 'local',
      })
    this.y.on('change', observer)
    return () => this.y.off('change', observer)
  }

  #name(id: number): string {
    return this.#names.get(id) ?? String(id)
  }
}

type Kind = 'xml' | 'text' | 'array' | 'map'
type Stored = Version & { content: Uint8Array }

/**
 * The versions of a Yjs document, in its `dovetail:versions` map. A version keeps a copy of
 * the content types only, so it does not hold the versions or the comment threads.
 */
class YjsVersions implements DocVersions {
  constructor(readonly handle: YjsDocHandle) {}

  get #map(): Y.Map<Stored> {
    return this.handle.doc.getMap<Stored>('dovetail:versions')
  }

  list(): Version[] {
    return [...this.#map.values()]
      .map(({ id, name, createdAt, by }) => ({ id, name, createdAt, by }))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  }

  create(options: { name?: string; by?: string | null } = {}): Version {
    const { doc, engine } = this.handle
    const copy = new Y.Doc()
    for (const [name, kind] of contentTypes(doc))
      replace(get(copy, name, kind), get(doc, name, kind))
    const version: Version = {
      id: `${doc.clientID}-${this.#map.size}`,
      name: options.name ?? `Version ${this.#map.size + 1}`,
      createdAt: new Date(engine.now()).toISOString(),
      by: options.by ?? null,
    }
    this.#map.set(version.id, { ...version, content: Y.encodeStateAsUpdate(copy) })
    copy.destroy()
    return version
  }

  open(id: string): DocHandle {
    return this.handle.engine.load(this.#content(id))
  }

  restore(id: string, origin?: unknown): void {
    const old = new Y.Doc()
    Y.applyUpdate(old, this.#content(id))
    const { doc } = this.handle
    doc.transact(() => {
      for (const [name, kind] of contentTypes(doc))
        replace(get(doc, name, kind), get(old, name, kind))
    }, origin)
    old.destroy()
  }

  onChange(listener: () => void): () => void {
    const observer = () => listener()
    this.#map.observe(observer)
    return () => this.#map.unobserve(observer)
  }

  #content(id: string): Uint8Array {
    const stored = this.#map.get(id)
    if (!stored) throw new Error(`No version "${id}" in this document.`)
    return stored.content
  }
}

/** The root types of the content: all the root types but the `dovetail:` ones. */
function contentTypes(doc: Y.Doc): [string, Kind][] {
  return [...doc.share]
    .filter(([name]) => !name.startsWith('dovetail:'))
    .map(([name, type]) => {
      if (type instanceof Y.XmlFragment) return [name, 'xml']
      if (type instanceof Y.Text) return [name, 'text']
      if (type instanceof Y.Array) return [name, 'array']
      if (type instanceof Y.Map) return [name, 'map']
      throw new Error(
        `The root type "${name}" has no kind yet. Get it with getText, getXmlFragment, ` +
          'getArray or getMap before you use versions.',
      )
    })
}

type Root = Y.XmlFragment | Y.Text | Y.Array<unknown> | Y.Map<unknown>

function get(doc: Y.Doc, name: string, kind: Kind): Root {
  if (kind === 'xml') return doc.getXmlFragment(name)
  if (kind === 'text') return doc.getText(name)
  if (kind === 'array') return doc.getArray(name)
  return doc.getMap(name)
}

const clone = (value: unknown) => (value instanceof Y.AbstractType ? value.clone() : value)

/** Makes `target` equal to `source`, a root type of the same kind in another document. */
function replace(target: Root, source: Root): void {
  if (target instanceof Y.XmlFragment && source instanceof Y.XmlFragment) {
    target.delete(0, target.length)
    target.insert(
      0,
      source.toArray().map(child => {
        if (child instanceof Y.XmlHook) throw new Error('Versions do not support Y.XmlHook.')
        return child.clone()
      }),
    )
  } else if (target instanceof Y.Text && source instanceof Y.Text) {
    target.delete(0, target.length)
    target.applyDelta(source.toDelta())
  } else if (target instanceof Y.Array && source instanceof Y.Array) {
    target.delete(0, target.length)
    target.insert(0, source.toArray().map(clone))
  } else if (target instanceof Y.Map && source instanceof Y.Map) {
    for (const key of [...target.keys()]) if (!source.has(key)) target.delete(key)
    for (const [key, value] of source.entries()) target.set(key, clone(value))
  }
}

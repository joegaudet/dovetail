// The DocEngine interface (ADR 0002, ADR 0013). It hides the CRDT engine: Yjs (the reference
// engine), Loro and Automerge. Each engine package implements it.

/** A JSON value. Awareness states and shared map values are JSON. */
export type JsonValue =
  null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

/** A JSON object. */
export type JsonObject = { [key: string]: JsonValue }

/**
 * The features of an engine. An engine gives a feature only when its ProseMirror binding has it
 * (the capability matrix of the plan). Code checks a feature here before it uses it.
 */
export interface EngineCapabilities {
  /** A Tiptap binding: the content of an editor is in the document. */
  tiptap: boolean
  /** Remote carets and selections, from awareness. */
  cursors: boolean
  /** Undo and redo of the changes of one origin only (`DocHandle.undoScope`). */
  undo: boolean
  /** Versions: create, list, open and restore (`DocHandle.versions`). */
  history: boolean
  /** Positions that follow edits (`DocHandle.relativePosition`), for comment anchors. */
  commentAnchors: boolean
  /** Ordered lists (`DocHandle.list`), for the rows and columns of a sheet document. */
  sheet: boolean
  /** Plain texts (`DocHandle.text`) that merge characters, for code documents. */
  code: boolean
}

/** The name of one feature of `EngineCapabilities`. */
export type Capability = keyof EngineCapabilities

/** The error for a feature that the engine does not have. */
export class CapabilityError extends Error {
  constructor(
    readonly engine: string,
    readonly capability: Capability,
  ) {
    super(
      `The "${engine}" engine does not support "${capability}". ` +
        `Check engine.capabilities.${capability} before you use it.`,
    )
    this.name = 'CapabilityError'
  }
}

/** Throws a `CapabilityError` when `engine` does not have `capability`. */
export function requireCapability(engine: DocEngine, capability: Capability): void {
  if (!engine.capabilities[capability]) throw new CapabilityError(engine.name, capability)
}

/** A CRDT engine: it makes documents. */
export interface DocEngine {
  /** The name of the engine, as `yjs`, `loro` or `automerge`. */
  readonly name: string
  readonly capabilities: EngineCapabilities
  /** A new, empty document. */
  create(): DocHandle
  /** A document from the bytes of `DocHandle.snapshot()` or `DocHandle.encodeUpdate()`. */
  load(snapshot: Uint8Array): DocHandle
}

/** One CRDT document. Updates, state vectors and snapshots are the bytes of the engine. */
export interface DocHandle {
  /** The engine that made this document. */
  readonly engine: DocEngine
  /** Merges an update from a peer or from storage. `origin` comes back in `onUpdate`. */
  applyUpdate(update: Uint8Array, origin?: unknown): void
  /** What this document has, for the first step of the sync (`doc-sync` step 1). */
  encodeStateVector(): Uint8Array
  /** The changes that a peer with `stateVector` does not have. All changes without it. */
  encodeUpdate(stateVector?: Uint8Array): Uint8Array
  /** The full state, for `DocEngine.load`. */
  snapshot(): Uint8Array
  /** Calls `listener` for each change, local or merged. Returns a function that stops it. */
  onUpdate(listener: (update: Uint8Array, origin: unknown) => void): () => void
  /**
   * A map of JSON values in the document, so it syncs with the content. Names that start
   * with `dovetail:` are for Dovetail (comment threads and versions).
   */
  map(name: string): SharedMap
  /**
   * An ordered list of JSON values in the document, so it syncs with the content. Names that
   * start with `dovetail:` are for Dovetail. An engine without `sheet` throws a
   * `CapabilityError`.
   */
  list(name: string): SharedList
  /**
   * A plain text in the document, so it syncs with the content. Names that start with
   * `dovetail:` are for Dovetail. An engine without `code` throws a `CapabilityError`.
   */
  text(name: string): SharedText
  /** The awareness of the document: the state of each client (user, cursor, typing). */
  readonly awareness: DocAwareness
  /** The versions of the document. Absent without `history`. */
  readonly versions?: DocVersions
  /** An undo scope for the changes of one origin (per-user undo). Absent without `undo`. */
  undoScope?(origin: unknown): UndoScope
  /**
   * A position in the root type `field` that stays on the same content while peers edit.
   * Absent without `commentAnchors`.
   */
  relativePosition?(field: string, index: number): Uint8Array
  /** The index of a relative position now, or null when its parent is gone. */
  absolutePosition?(position: Uint8Array): number | null
  /** Stops the document and its awareness. */
  destroy(): void
}

/** A map of JSON values in a document. Each key merges on its own (the last write wins). */
export interface SharedMap {
  get(key: string): JsonValue | undefined
  set(key: string, value: JsonValue, origin?: unknown): void
  delete(key: string, origin?: unknown): void
  entries(): [string, JsonValue][]
  /** Calls `listener` with the changed keys, for local and merged changes. */
  onChange(listener: (keys: string[], origin: unknown) => void): () => void
}

/**
 * One change of a list, in the order of the list: keep `retain` items, add the `insert`
 * values, or remove `delete` items.
 */
export type ListDelta = ({ retain: number } | { insert: JsonValue[] } | { delete: number })[]

/**
 * An ordered list of JSON values in a document. Inserts and deletes of peers merge: each item
 * keeps its place among the items that were next to it.
 */
export interface SharedList {
  /** The value at `index`, or undefined after the end. */
  get(index: number): JsonValue | undefined
  toArray(): JsonValue[]
  /** Adds `values` before the item at `index`. `index` equal to the length adds at the end. */
  insert(index: number, values: JsonValue[], origin?: unknown): void
  /** Removes `count` items from `index`. */
  delete(index: number, count: number, origin?: unknown): void
  /** Calls `listener` with the change, for local and merged changes. */
  onChange(listener: (delta: ListDelta, origin: unknown) => void): () => void
}

/**
 * One change of a text, in the order of the text: keep `retain` characters, add the `insert`
 * characters, or remove `delete` characters.
 */
export type TextDelta = ({ retain: number } | { insert: string } | { delete: number })[]

/**
 * A plain text in a document. Inserts and deletes of peers merge character by character: each
 * character keeps its place among the characters that were next to it.
 */
export interface SharedText {
  toString(): string
  /** Adds `text` before the character at `index`. `index` equal to the length adds at the end. */
  insert(index: number, text: string, origin?: unknown): void
  /** Removes `count` characters from `index`. */
  delete(index: number, count: number, origin?: unknown): void
  /** Calls `listener` with the change, for local and merged changes. */
  onChange(listener: (delta: TextDelta, origin: unknown) => void): () => void
}

/** The change of an awareness: the client ids that came, changed and went. */
export interface AwarenessChange {
  added: string[]
  updated: string[]
  removed: string[]
  /** True when the local state changed. Send `getLocalState()` in an `awareness` message. */
  local: boolean
}

/**
 * The state of each client of a document: the user, the status, the cursor and typing. It
 * matches the `awareness` message of the protocol: a JSON state for each `clientId`.
 */
export interface DocAwareness {
  /** The id of this client in `getStates()`. */
  readonly clientId: string
  getLocalState(): JsonObject | null
  /** Sets the local state. null removes this client. */
  setLocalState(state: JsonObject | null): void
  setLocalStateField(field: string, value: JsonValue): void
  /** The state of each client, this client included. */
  getStates(): Map<string, JsonObject>
  /** Applies the state of a remote client from an `awareness` message. null removes it. */
  applyRemoteState(clientId: string, state: JsonObject | null): void
  /** Calls `listener` for each change. Returns a function that stops it. */
  onChange(listener: (change: AwarenessChange) => void): () => void
}

/** A named version of a document. */
export interface Version {
  id: string
  name: string
  /** An ISO 8601 date-time. */
  createdAt: string
  /** The id of the user that made the version, or null. */
  by: string | null
}

/** The versions of a document. They are in the document, so they sync. */
export interface DocVersions {
  /** The versions, the oldest first. */
  list(): Version[]
  /** Keeps the content now as a new version. */
  create(options?: { name?: string; by?: string | null }): Version
  /** A new document with the content of a version, for a preview. Destroy it after use. */
  open(id: string): DocHandle
  /**
   * Makes the content equal to the version, as a new change with `origin`. The comment
   * threads and the versions stay.
   */
  restore(id: string, origin?: unknown): void
  /** Calls `listener` when a version is added, here or by a peer. */
  onChange(listener: () => void): () => void
}

/** The undo and redo of one origin. */
export interface UndoScope {
  undo(): boolean
  redo(): boolean
  readonly canUndo: boolean
  readonly canRedo: boolean
  destroy(): void
}

/** A `doc-sync` step of the protocol, with bytes. The transport encodes them as base64. */
export type DocSyncStep = { step: 1; stateVector: Uint8Array } | { step: 2; update: Uint8Array }

/** Step 1: what this document has. Send it when the client joins the room. */
export function syncStep1(handle: DocHandle): DocSyncStep {
  return { step: 1, stateVector: handle.encodeStateVector() }
}

/**
 * Applies a `doc-sync` step from a peer. Step 1 gives the step 2 answer to send back. Step 2
 * merges the update with `origin` and gives nothing to send.
 */
export function applySyncStep(
  handle: DocHandle,
  message: DocSyncStep,
  origin?: unknown,
): DocSyncStep | null {
  if (message.step === 1) return { step: 2, update: handle.encodeUpdate(message.stateVector) }
  handle.applyUpdate(message.update, origin)
  return null
}

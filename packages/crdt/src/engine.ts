// The DocEngine interface (ADR 0002). It hides the CRDT engine: Yjs (the reference engine),
// Loro and Automerge. Milestone M3 can extend it; each engine package implements it.

/** The features of an engine. An engine gives a feature only when its ProseMirror binding has it. */
export interface EngineCapabilities {
  tiptap: boolean
  cursors: boolean
  undo: boolean
  history: boolean
  commentAnchors: boolean
}

/** A CRDT engine: it makes documents. */
export interface DocEngine {
  /** The name of the engine, as `yjs`, `loro` or `automerge`. */
  readonly name: string
  readonly capabilities: EngineCapabilities
  /** A new, empty document. */
  create(): DocHandle
  /** A document from a snapshot of `DocHandle.snapshot()`. */
  load(snapshot: Uint8Array): DocHandle
}

/** One CRDT document. Updates, state vectors and snapshots are the bytes of the engine. */
export interface DocHandle {
  /** Merges an update from a peer or from storage. `origin` comes back in `onUpdate`. */
  applyUpdate(update: Uint8Array, origin?: unknown): void
  /** What this document has, for the first step of the sync (`doc-sync` step 1). */
  encodeStateVector(): Uint8Array
  /** The changes that a peer with `stateVector` does not have. All changes without it. */
  encodeUpdate(stateVector?: Uint8Array): Uint8Array
  /** The full state, for version history and for `DocEngine.load`. */
  snapshot(): Uint8Array
  /** Calls `listener` for each change, local or merged. Returns a function that stops it. */
  onUpdate(listener: (update: Uint8Array, origin: unknown) => void): () => void
  /** An undo scope for the changes of one origin (per-user undo). Absent without `undo`. */
  undoScope?(origin: unknown): UndoScope
  /** A position that stays on the same content while peers edit. Absent without `commentAnchors`. */
  relativePosition?(index: number): Uint8Array
  /** The index of a relative position now, or null when its content is gone. */
  absolutePosition?(position: Uint8Array): number | null
  destroy(): void
}

/** The undo and redo of one origin. */
export interface UndoScope {
  undo(): boolean
  redo(): boolean
  readonly canUndo: boolean
  readonly canRedo: boolean
  destroy(): void
}

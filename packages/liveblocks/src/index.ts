// The Liveblocks adapter (ADR 0003, ADR 0017).
// - Doc sync: `@liveblocks/yjs` syncs the Yjs document of a handle (Yjs only).
// - Presence: the Liveblocks presence of the room, as the awareness of a handle.
// - Store feed: feed messages that the server broadcasts to the room, into a store sink.
import { LiveblocksYjsProvider } from '@liveblocks/yjs'
import type { ProviderOptions } from '@liveblocks/yjs'
import type { DocAwareness, DocHandle, JsonObject } from '@dovetail-ts/crdt'
import { parseMessage } from '@dovetail-ts/protocol'
import type { StoreOp } from '@dovetail-ts/protocol'
import { requireYjs } from './yjs'

export { EngineError } from './engine-error'

/** The name of this package. */
export const PACKAGE_NAME = '@dovetail-ts/liveblocks'

/** A kind of adapter (ADR 0003). */
export type AdapterKind = 'StoreFeed' | 'DocSync' | 'Presence'

/** The kinds that this adapter supports. */
export const kinds = ['StoreFeed', 'DocSync', 'Presence'] as const satisfies readonly AdapterKind[]

/**
 * Where the store feed puts each op. The `StoreSink` of `@dovetail-ts/core` is one. With the
 * optimistic ledger, give `{ apply: op => ledger.receive(op) }` (ADR 0011).
 */
export interface StoreSink {
  apply(op: StoreOp): void
}

/** A broadcast event of a room. The REST API of Liveblocks sends it with `connectionId` -1. */
export interface RoomEvent {
  connectionId: number
  user: unknown
  event: unknown
}

/** One other user of a room, with the presence of that user. */
export interface RoomUser {
  readonly connectionId: number
  readonly presence: Readonly<Record<string, unknown>>
}

/** The parts of a Liveblocks `Room` that the presence and the store feed use. */
export interface LiveblocksRoom {
  readonly id: string
  updatePresence(patch: JsonObject): void
  getOthers(): readonly RoomUser[]
  subscribe(type: 'event', listener: (message: RoomEvent) => void): () => void
  subscribe(type: 'others', listener: (others: readonly RoomUser[]) => void): () => void
}

/**
 * Syncs the Yjs document of a handle with a Liveblocks room. Throws an `EngineError` for a
 * document of another engine. `provider.destroy()` stops the sync.
 */
export function liveblocksSync(
  room: ConstructorParameters<typeof LiveblocksYjsProvider>[0],
  handle: DocHandle,
  options?: ProviderOptions,
): LiveblocksYjsProvider {
  return new LiveblocksYjsProvider(room, requireYjs(handle, 'Liveblocks').doc, options)
}

export interface LiveblocksPresenceOptions {
  /** The presence field of the awareness state. Not `__yjs`: `@liveblocks/yjs` uses it. */
  key?: string
}

/**
 * Puts the local awareness state in the Liveblocks presence of the room, and the presence of
 * the others in the awareness. The id of another user is its connection id. Returns a function
 * that stops it.
 */
export function liveblocksPresence(
  room: LiveblocksRoom,
  awareness: DocAwareness,
  options: LiveblocksPresenceOptions = {},
): () => void {
  const key = options.key ?? 'dovetail'
  const send = (state: JsonObject | null) => room.updatePresence({ [key]: state })
  let remote = new Set<string>()

  const local = awareness.getLocalState()
  if (local) send(local)
  const stopLocal = awareness.onChange(change => {
    if (change.local) send(awareness.getLocalState())
  })
  const applyOthers = (others: readonly RoomUser[]) => {
    const now = new Set<string>()
    for (const other of others) {
      const state = other.presence[key]
      if (!isJsonObject(state)) continue
      const id = String(other.connectionId)
      now.add(id)
      awareness.applyRemoteState(id, state)
    }
    for (const id of remote) if (!now.has(id)) awareness.applyRemoteState(id, null)
    remote = now
  }
  // The `others` event comes only at a change, so read the users that are in the room now.
  applyOthers(room.getOthers())
  const stopOthers = room.subscribe('others', applyOthers)

  return () => {
    stopLocal()
    stopOthers()
    for (const id of remote) awareness.applyRemoteState(id, null)
    remote = new Set()
    send(null)
  }
}

/**
 * Applies the ops of each Dovetail `feed` message that the server broadcasts to the room. The
 * backend sends it with the REST API of Liveblocks. The adapter ignores the events of other
 * clients and each event that is not a valid feed message of this room. Returns a function
 * that stops it.
 */
export function liveblocksStoreFeed(room: LiveblocksRoom, sink: StoreSink): () => void {
  return room.subscribe('event', ({ connectionId, event }) => {
    // A client can broadcast too. Only the server (connection id -1) can change the store.
    if (connectionId !== -1) return
    const result = parseMessage(event, { from: 'server' })
    if (!result.ok || result.message.type !== 'feed' || result.message.room !== room.id) return
    for (const op of result.message.ops) sink.apply(op)
  })
}

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// The Supabase Realtime adapter (ADR 0003, ADR 0017).
// - Store feed: the Postgres changes of some tables, as JSON:API upserts and deletes.
// - Presence: the presence of a channel, as the awareness of a document.
import type { RealtimePostgresChangesPayload, RealtimePresenceState } from '@supabase/supabase-js'
import { parseMessage } from '@dovetail-ts/protocol'
import type { JsonObject, JsonValue, Resource, StoreOp } from '@dovetail-ts/protocol'

/** The name of this package. */
export const PACKAGE_NAME = '@dovetail-ts/supabase'

/** A kind of adapter (ADR 0003). */
export type AdapterKind = 'StoreFeed' | 'DocSync' | 'Presence'

/** The kinds that this adapter supports. */
export const kinds = ['StoreFeed', 'Presence'] as const satisfies readonly AdapterKind[]

/**
 * Where the store feed puts each op. The `StoreSink` of `@dovetail-ts/core` is one. With the
 * optimistic ledger, give `{ apply: op => ledger.receive(op) }` (ADR 0011).
 */
export interface StoreSink {
  apply(op: StoreOp): void
}

/** The awareness of a document, as `DocAwareness` of `@dovetail-ts/crdt` has it. */
export interface AwarenessLike {
  readonly clientId: string
  getLocalState(): JsonObject | null
  applyRemoteState(clientId: string, state: JsonObject | null): void
  onChange(listener: (change: { local: boolean }) => void): () => void
}

/** The options of a channel that the adapter gives. */
export interface ChannelOptions {
  config: { presence?: { key?: string } }
}

/** The parts of a Supabase `RealtimeChannel` that the adapter uses. */
export interface RealtimeChannelLike {
  on(
    type: 'postgres_changes',
    filter: { event: '*'; schema: string; table: string; filter?: string },
    callback: (payload: RealtimePostgresChangesPayload<JsonObject>) => void,
  ): RealtimeChannelLike
  on(type: 'presence', filter: { event: 'sync' }, callback: () => void): RealtimeChannelLike
  subscribe(callback?: (status: string) => void): RealtimeChannelLike
  track(payload: JsonObject): Promise<unknown>
  untrack(): Promise<unknown>
  presenceState(): RealtimePresenceState<JsonObject>
}

/** The parts of a `SupabaseClient` that the adapter uses. */
export interface SupabaseLike {
  channel(name: string, options?: ChannelOptions): RealtimeChannelLike
  removeChannel(channel: RealtimeChannelLike): Promise<unknown>
}

/** A row of a table. The old row of an update or a delete can have some columns only. */
export type Row = { [column: string]: JsonValue | undefined }

/** How the rows of one table become resources. */
export interface TableMapper {
  /** The default is `public`. */
  schema?: string
  table: string
  /** A Postgres changes filter, as `list_id=eq.42`. */
  filter?: string
  /** The resource type. The default is the table name. */
  type?: string
  /**
   * The resource id of a row. The default is `String(row.id)`. A delete gives only the primary
   * key without `REPLICA IDENTITY FULL`, so use only the primary key columns here.
   */
  id?: (row: Row) => string
  /** The other members of the resource. The default puts each column but `id` in `attributes`. */
  resource?: (row: JsonObject) => Omit<Resource, 'type' | 'id'>
}

/**
 * Puts the Postgres changes of the tables in the sink, on one channel: an insert or an update
 * upserts the resource of the row, and a delete removes the record. Each op goes through
 * `parseMessage`, so an op that is not valid JSON:API does not get to the store. Returns a
 * function that stops it.
 */
export function supabaseStoreFeed(
  client: SupabaseLike,
  sink: StoreSink,
  options: { tables: TableMapper[]; channel?: string },
): () => void {
  const channel = client.channel(options.channel ?? 'dovetail:store-feed')
  for (const mapper of options.tables) {
    const { schema = 'public', table, filter } = mapper
    channel.on('postgres_changes', { event: '*', schema, table, filter }, payload => {
      const op = toOp(mapper, payload)
      // The cursor is not used: the check is only for the op.
      const checked = op && parseMessage({ type: 'feed', room: 'supabase', cursor: '0', ops: [op] })
      if (checked?.ok && checked.message.type === 'feed') sink.apply(checked.message.ops[0]!)
    })
  }
  channel.subscribe()
  return () => void client.removeChannel(channel)
}

function toOp(
  mapper: TableMapper,
  payload: RealtimePostgresChangesPayload<JsonObject>,
): StoreOp | null {
  const type = mapper.type ?? mapper.table
  const idOf = mapper.id ?? defaultId
  if (payload.eventType === 'DELETE') {
    const id = idOf(payload.old)
    return id ? { op: 'delete', ref: { type, id } } : null
  }
  const row = payload.new
  const id = idOf(row)
  if (!id) return null
  const rest = (mapper.resource ?? defaultResource)(row)
  return { op: 'upsert', document: { data: { ...rest, type, id } } }
}

function defaultId(row: Row): string {
  const id = row['id']
  return typeof id === 'string' || (typeof id === 'number' && Number.isFinite(id)) ? String(id) : ''
}

function defaultResource(row: JsonObject): Omit<Resource, 'type' | 'id'> {
  const { id: _id, ...attributes } = row
  return { attributes }
}

/**
 * Puts the local awareness state in the presence of a Supabase channel, and the presence of
 * the others in the awareness. The presence key is the client id of the awareness. Returns a
 * function that stops it.
 */
export function supabasePresence(
  client: SupabaseLike,
  awareness: AwarenessLike,
  options: { channel: string },
): () => void {
  const self = awareness.clientId
  const channel = client.channel(options.channel, { config: { presence: { key: self } } })
  let joined = false
  let remote = new Set<string>()

  const send = () => {
    if (!joined) return
    const state = awareness.getLocalState()
    void (state ? channel.track(state) : channel.untrack())
  }
  const stopLocal = awareness.onChange(change => {
    if (change.local) send()
  })
  channel.on('presence', { event: 'sync' }, () => {
    const now = new Set<string>()
    for (const [key, metas] of Object.entries(channel.presenceState())) {
      // One key can have more than one meta (one for each tab). The last one is the newest.
      const last = metas.at(-1)
      if (key === self || !last) continue
      const { presence_ref: _ref, ...state } = last
      now.add(key)
      awareness.applyRemoteState(key, state)
    }
    for (const key of remote) if (!now.has(key)) awareness.applyRemoteState(key, null)
    remote = now
  })
  channel.subscribe(status => {
    joined = status === 'SUBSCRIBED'
    send()
  })

  return () => {
    stopLocal()
    for (const key of remote) awareness.applyRemoteState(key, null)
    remote = new Set()
    void client.removeChannel(channel)
  }
}

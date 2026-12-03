import { afterEach, describe, expect, it } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import type {
  RealtimePostgresChangesPayload,
  RealtimePresenceState,
  SupabaseClient,
} from '@supabase/supabase-js'
import type { DocAwareness, JsonObject } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { StoreOp } from '@dovetail-ts/protocol'
import { PACKAGE_NAME, kinds, supabasePresence, supabaseStoreFeed } from '../src/index.ts'
import type { ChannelOptions, RealtimeChannelLike, SupabaseLike } from '../src/index.ts'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

// A compile-time check: a real Supabase client is a `SupabaseLike`.
const clientFits: SupabaseClient extends SupabaseLike ? true : false = true

type Row = { id: number; title: string; done: boolean }
type ChangeListener = (payload: RealtimePostgresChangesPayload<JsonObject>) => void
type Binding = { schema: string; table: string; filter?: string; listener: ChangeListener }

/** A channel that the test drives, with the parts of a Supabase channel that the adapter uses. */
class FakeChannel implements RealtimeChannelLike {
  bindings: Binding[] = []
  presenceListeners: (() => void)[] = []
  status: ((status: string) => void) | undefined
  subscribed = false
  tracked: JsonObject | null = null
  state: RealtimePresenceState<JsonObject> = {}

  constructor(
    readonly name: string,
    readonly options: ChannelOptions | undefined,
  ) {}

  on(
    type: 'postgres_changes',
    filter: { event: '*'; schema: string; table: string; filter?: string },
    callback: ChangeListener,
  ): this
  on(type: 'presence', filter: { event: 'sync' }, callback: () => void): this
  on(
    type: 'postgres_changes' | 'presence',
    filter: { event: string; schema?: string; table?: string; filter?: string },
    callback: ChangeListener | (() => void),
  ): this {
    if (type === 'presence') this.presenceListeners.push(callback as () => void)
    else {
      const { schema = '', table = '', filter: rowFilter } = filter
      this.bindings.push({ schema, table, filter: rowFilter, listener: callback as ChangeListener })
    }
    return this
  }
  subscribe(callback?: (status: string) => void): this {
    this.status = callback
    this.subscribed = true
    return this
  }
  async track(payload: JsonObject): Promise<'ok'> {
    this.tracked = payload
    return 'ok'
  }
  async untrack(): Promise<'ok'> {
    this.tracked = null
    return 'ok'
  }
  presenceState(): RealtimePresenceState<JsonObject> {
    return this.state
  }
  /** A change of the server, as the client gives it to the listeners of the table. */
  change(payload: RealtimePostgresChangesPayload<Row>): void {
    for (const binding of this.bindings) {
      if (binding.table === payload.table) binding.listener(payload)
    }
  }
  sync(state: RealtimePresenceState<JsonObject>): void {
    this.state = state
    for (const listener of this.presenceListeners) listener()
  }
}

class FakeClient implements SupabaseLike {
  channels: FakeChannel[] = []
  removed: FakeChannel[] = []
  channel(name: string, options?: ChannelOptions): FakeChannel {
    const channel = new FakeChannel(name, options)
    this.channels.push(channel)
    return channel
  }
  async removeChannel(channel: RealtimeChannelLike): Promise<'ok'> {
    this.removed.push(this.channels.find(c => c === channel)!)
    return 'ok'
  }
}

const base = {
  schema: 'public',
  table: 'todos',
  commit_timestamp: '2026-12-03T10:00:00Z',
  errors: [],
}
const row: Row = { id: 7, title: 'Milk', done: false }

it('exports its package name', () => {
  expect(PACKAGE_NAME).toBe('@dovetail-ts/supabase')
  expect(clientFits).toBe(true)
})

it('supports the store feed and presence', () => {
  expect(kinds).toEqual(['StoreFeed', 'Presence'])
})

describe('supabaseStoreFeed', () => {
  function start(tables: Parameters<typeof supabaseStoreFeed>[2]['tables']) {
    const client = new FakeClient()
    const ops: StoreOp[] = []
    const stop = supabaseStoreFeed(client, { apply: op => ops.push(op) }, { tables })
    cleanups.push(stop)
    return { client, channel: client.channels[0]!, ops, stop }
  }

  it('listens to each change of each table on one channel', () => {
    const { client, channel } = start([
      { table: 'todos' },
      { schema: 'app', table: 'lists', filter: 'owner=eq.42' },
    ])
    expect(client.channels).toHaveLength(1)
    expect(channel.subscribed).toBe(true)
    expect(
      channel.bindings.map(({ schema, table, filter }) => ({ schema, table, filter })),
    ).toEqual([
      { schema: 'public', table: 'todos', filter: undefined },
      { schema: 'app', table: 'lists', filter: 'owner=eq.42' },
    ])
  })

  it('upserts the row of an insert and of an update, by default with the table as the type', () => {
    const { channel, ops } = start([{ table: 'todos' }])
    channel.change({ ...base, eventType: 'INSERT', new: row, old: {} })
    channel.change({ ...base, eventType: 'UPDATE', new: { ...row, done: true }, old: { id: 7 } })
    expect(ops).toEqual([
      {
        op: 'upsert',
        document: { data: { type: 'todos', id: '7', attributes: { title: 'Milk', done: false } } },
      },
      {
        op: 'upsert',
        document: { data: { type: 'todos', id: '7', attributes: { title: 'Milk', done: true } } },
      },
    ])
  })

  it('deletes the record of a delete from the primary key only', () => {
    // Without REPLICA IDENTITY FULL, `old` has only the primary key.
    const { channel, ops } = start([{ table: 'todos' }])
    channel.change({ ...base, eventType: 'DELETE', new: {}, old: { id: 7 } })
    expect(ops).toEqual([{ op: 'delete', ref: { type: 'todos', id: '7' } }])
  })

  it('uses the mapper of the table', () => {
    const { channel, ops } = start([
      {
        table: 'todos',
        type: 'todo',
        id: row => String(row['id']),
        resource: row => ({
          attributes: { title: row['title'] ?? null },
          relationships: { list: { data: { type: 'list', id: '1' } } },
        }),
      },
    ])
    channel.change({ ...base, eventType: 'INSERT', new: row, old: {} })
    channel.change({ ...base, eventType: 'DELETE', new: {}, old: { id: 7 } })
    expect(ops).toEqual([
      {
        op: 'upsert',
        document: {
          data: {
            type: 'todo',
            id: '7',
            attributes: { title: 'Milk' },
            relationships: { list: { data: { type: 'list', id: '1' } } },
          },
        },
      },
      { op: 'delete', ref: { type: 'todo', id: '7' } },
    ])
  })

  it('skips a row without an id', () => {
    const { channel, ops } = start([{ table: 'todos' }])
    channel.change({ ...base, eventType: 'DELETE', new: {}, old: {} })
    channel.change({ ...base, eventType: 'INSERT', new: { ...row, id: Number.NaN }, old: {} })
    expect(ops).toEqual([])
  })

  it('skips an op that parseMessage refuses', () => {
    // An id longer than the name limit (256) of the protocol.
    const { channel, ops } = start([{ table: 'todos', id: () => 'x'.repeat(300) }])
    channel.change({ ...base, eventType: 'INSERT', new: row, old: {} })
    expect(ops).toEqual([])
  })

  it('removes the channel when it stops', () => {
    const { client, channel, stop } = start([{ table: 'todos' }])
    stop()
    expect(client.removed).toEqual([channel])
  })
})

describe('supabasePresence', () => {
  function start() {
    const handle = yjsEngine().create()
    cleanups.push(() => handle.destroy())
    const client = new FakeClient()
    const stop = supabasePresence(client, handle.awareness, { channel: 'room:notes-42' })
    cleanups.push(stop)
    return { client, channel: client.channels[0]!, awareness: handle.awareness, stop }
  }

  const remote = (awareness: DocAwareness) =>
    Object.fromEntries([...awareness.getStates()].filter(([id]) => id !== awareness.clientId))

  it('uses the awareness client id as the presence key', () => {
    const { channel, awareness } = start()
    expect(channel.name).toBe('room:notes-42')
    expect(channel.options).toEqual({ config: { presence: { key: awareness.clientId } } })
  })

  it('tracks the local state after the channel joins, and at each local change', () => {
    const { channel, awareness } = start()
    awareness.setLocalState({ user: 'ann' })
    expect(channel.tracked).toBeNull()
    channel.status?.('SUBSCRIBED')
    expect(channel.tracked).toEqual({ user: 'ann' })
    awareness.setLocalStateField('typing', true)
    expect(channel.tracked).toEqual({ user: 'ann', typing: true })
    awareness.setLocalState(null)
    expect(channel.tracked).toBeNull()
  })

  it('applies the presence state of the others, without the presence ref', () => {
    const { channel, awareness } = start()
    channel.sync({
      [awareness.clientId]: [{ presence_ref: 'a1', user: 'ann' }],
      bob: [
        { presence_ref: 'b1', user: 'bob' },
        { presence_ref: 'b2', user: 'bob', typing: true },
      ],
    })
    expect(remote(awareness)).toEqual({ bob: { user: 'bob', typing: true } })
    channel.sync({})
    expect(remote(awareness)).toEqual({})
  })

  it('stops: removes the remote states and the channel', () => {
    const { client, channel, awareness, stop } = start()
    channel.sync({ bob: [{ presence_ref: 'b1', user: 'bob' }] })
    stop()
    expect(remote(awareness)).toEqual({})
    expect(client.removed).toEqual([channel])
  })
})

// The live test runs only when SUPABASE_URL and SUPABASE_ANON_KEY name a Supabase project. It
// uses presence only, so it needs no table. The default gate does not set them.
const LIVE_URL = process.env['SUPABASE_URL']
const LIVE_KEY = process.env['SUPABASE_ANON_KEY']
if (LIVE_URL && LIVE_KEY) {
  describe('live: Supabase Realtime', () => {
    it('moves a presence state between two clients', async () => {
      const channel = `dovetail-${Date.now()}`
      const [ann, bob] = [yjsEngine().create(), yjsEngine().create()]
      cleanups.push(
        () => ann.destroy(),
        () => bob.destroy(),
      )
      for (const handle of [ann, bob]) {
        const client = createClient(LIVE_URL, LIVE_KEY)
        const stop = supabasePresence(client, handle.awareness, { channel })
        cleanups.push(stop, () => void client.realtime.disconnect())
      }
      ann.awareness.setLocalState({ user: 'ann' })
      await until(() =>
        [...bob.awareness.getStates().values()].some(state => state['user'] === 'ann'),
      )
    }, 30_000)
  })
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 250 && !check(); i++) await new Promise(r => setTimeout(r, 100))
  expect(check()).toBe(true)
}

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Resource, ResourceIdentifier, StoreOp } from '@dovetail-ts/protocol'
import { Connection, SyncClient, WriteQueue, openDovetailDB } from '../src/index.ts'
import type { StoreSink, SyncState } from '../src/index.ts'
import { installFakeIndexedDB } from '../../test-support/src/index.ts'
import { FakeServer, settle } from './helpers.ts'
import type { FakeServerOptions } from './helpers.ts'
import { FakeChannels, FakeLocks } from './tabs-fakes.ts'

/** A store in memory. A push merges the attributes, as `store.push` does. */
class MemorySink implements StoreSink {
  records = new Map<string, Resource>()

  apply(op: StoreOp): void {
    if (op.op === 'delete') {
      this.records.delete(`${op.ref.type}:${op.ref.id}`)
      return
    }
    const data = op.document.data
    for (const r of Array.isArray(data) ? data : data ? [data] : []) {
      const before = this.records.get(`${r.type}:${r.id}`)
      this.records.set(`${r.type}:${r.id}`, {
        ...r,
        attributes: { ...before?.attributes, ...r.attributes },
      })
    }
  }

  peek(ref: ResourceIdentifier): Resource | undefined {
    return this.records.get(`${ref.type}:${ref.id}`)
  }

  title(id: string): unknown {
    return this.records.get(`note:${id}`)?.attributes?.['title']
  }
}

const edit = (id: string, title: string): StoreOp => ({
  op: 'upsert',
  document: { data: { type: 'note', id, attributes: { title } } },
})

/** One origin: a server, and the locks and channels that its tabs share. */
function origin(options: FakeServerOptions = {}) {
  const server = new FakeServer(options)
  const locks = new FakeLocks()
  const channels = new FakeChannels()
  const tabs: SyncClient[] = []
  /** Opens a tab: a connection, a store, a queue on the shared IndexedDB, and a sync client. */
  const tab = async () => {
    const connection = new Connection({
      transport: () => server.hub.connect(),
      clock: server.clock,
      network: server.network,
      random: () => 1,
      backoff: { base: 100, max: 1000 },
      ackTimeout: 5000,
    })
    const sink = new MemorySink()
    const client = new SyncClient({
      connection,
      sink,
      queue: new WriteQueue(await openDovetailDB()),
      locks,
      channel: channels.channel(),
      clock: server.clock,
      random: () => 1,
      backoff: { base: 100, max: 1000 },
    })
    tabs.push(client)
    await client.start()
    connection.connect()
    return { client, sink, connection }
  }
  return { server, clock: server.clock, tab, tabs }
}

describe('SyncClient', () => {
  let uninstall = () => {}
  let open: SyncClient[] = []
  beforeEach(() => (uninstall = installFakeIndexedDB()))
  afterEach(async () => {
    await Promise.all(open.map(client => client.stop()))
    open = []
    uninstall()
  })

  async function setup(options: FakeServerOptions = {}) {
    const o = origin(options)
    const first = await o.tab()
    open = o.tabs
    await settle(o.clock)
    return { ...o, ...first }
  }

  it('applies a write at once, sends it, and empties the queue on the ack', async () => {
    const { server, clock, client, sink } = await setup()
    const id = await client.write('note:1', edit('1', 'A'))
    expect(sink.title('1')).toBe('A')
    await settle(clock)
    expect(server.sent('write')).toEqual([expect.objectContaining({ id, room: 'note:1' })])
    expect(client.state.queued).toBe(0)
    expect(client.state.leader).toBe(true)
  })

  it('joins the room of a write before it sends the write', async () => {
    const { server, clock, client } = await setup()
    await client.write('note:1', edit('1', 'A'))
    await settle(clock)
    expect(server.received.map(m => m.type)).toEqual(['hello', 'join', 'write'])
  })

  it('queues writes while offline, and sends them when the network is back', async () => {
    const { server, clock, client } = await setup()
    server.network.set('offline')
    await settle(clock)
    await client.write('note:1', edit('1', 'A'))
    await client.write('note:1', edit('2', 'B'))
    await settle(clock)
    expect(client.state).toEqual(expect.objectContaining({ online: false, queued: 2 }))
    server.network.set('online')
    await settle(clock)
    expect(server.sent('write').map(w => w.op)).toEqual([edit('1', 'A'), edit('2', 'B')])
    expect(client.state).toEqual(expect.objectContaining({ online: true, queued: 0 }))
  })

  it('puts a rejected write in the dead letters, rolls it back, and can retry it', async () => {
    let refuse = true
    const { clock, client, sink } = await setup({
      onWrite: () => (refuse ? { status: 422, errors: [{ title: 'Invalid' }] } : { ack: true }),
    })
    const id = await client.write('note:1', edit('tmp-1', ''))
    await settle(clock)
    expect(sink.records.has('note:tmp-1')).toBe(false)
    expect(client.state.deadLetters).toEqual([
      expect.objectContaining({ id, status: 422, errors: [{ title: 'Invalid' }] }),
    ])
    expect(client.state.errors).toEqual([expect.objectContaining({ id, status: 422 })])
    refuse = false
    await client.retry(id)
    expect(sink.title('tmp-1')).toBe('')
    await settle(clock)
    expect(client.state.deadLetters).toEqual([])
    expect(client.state.errors).toEqual([])
    expect(client.state.queued).toBe(0)
  })

  it('discards a dead letter', async () => {
    const { clock, client } = await setup({ onWrite: () => ({ status: 409, errors: [] }) })
    const id = await client.write('note:1', edit('1', 'A'))
    await settle(clock)
    await client.discard(id)
    expect(client.state.deadLetters).toEqual([])
    expect(client.state.errors).toEqual([])
  })

  it('retries a write with backoff after a network error', async () => {
    let fail = 1
    const { server, clock, client } = await setup({
      onWrite: () => (fail-- > 0 ? 'drop' : { ack: true }),
    })
    await client.write('note:1', edit('1', 'A'))
    await settle(clock)
    expect(client.state.queued).toBe(1)
    await settle(clock, 1000)
    await settle(clock, 1000)
    expect(server.sent('write')).toHaveLength(2)
    expect(client.state.queued).toBe(0)
  })

  it('sends a write again after the ack timeout, so the queue does not stop', async () => {
    let silent = 1
    const { server, clock, client } = await setup({
      onWrite: () => (silent-- > 0 ? 'none' : { ack: true }),
    })
    await client.write('note:1', edit('1', 'A'))
    await settle(clock, 5000)
    await settle(clock, 1000)
    expect(server.sent('write')).toHaveLength(2)
    expect(client.state.queued).toBe(0)
  })

  it('waits in stop() for the send in flight, and its queue work', async () => {
    const { server, clock, client } = await setup({ onWrite: () => 'none' })
    open = []
    await client.write('note:1', edit('1', 'A'))
    await settle(clock)
    let stopped = false
    const stopping = client.stop().then(() => (stopped = true))
    await settle(clock)
    expect(stopped).toBe(false)
    server.push({ type: 'ack', ref: server.sent('write')[0]!.id })
    await settle(clock)
    await stopping
    expect(stopped).toBe(true)
    expect(await new WriteQueue(await openDovetailDB()).writes()).toEqual([])
  })

  it('maps a temporary id to the server id in the writes that wait for it', async () => {
    const { server, clock, client, sink } = await setup({
      onWrite: op =>
        op.op === 'upsert' && !Array.isArray(op.document.data) && op.document.data?.id === 'tmp-1'
          ? {
              ack: true,
              document: { data: { type: 'note', id: '41', attributes: { title: 'New' } } },
            }
          : { ack: true },
    })
    server.network.set('offline')
    await settle(clock)
    await client.write('note:1', edit('tmp-1', 'New'))
    await client.write('note:1', edit('tmp-1', 'Newer'))
    server.network.set('online')
    await settle(clock)
    expect(server.sent('write').map(w => w.op)).toEqual([edit('tmp-1', 'New'), edit('41', 'Newer')])
    expect(sink.title('41')).toBe('Newer')
    expect(sink.records.has('note:tmp-1')).toBe(false)
  })

  it('keeps queued writes after a reload, and applies them again', async () => {
    const o = origin()
    const first = await o.tab()
    o.server.network.set('offline')
    await settle(o.clock)
    await first.client.write('note:1', edit('1', 'A'))
    await first.client.stop()
    const second = await o.tab()
    open = [second.client]
    await settle(o.clock)
    expect(second.client.state.queued).toBe(1)
    expect(second.sink.title('1')).toBe('A')
    o.server.network.set('online')
    await settle(o.clock)
    expect(o.server.sent('write')).toHaveLength(1)
    expect(second.client.state.queued).toBe(0)
  })

  it('after a reload, a reject puts back the server state of the record', async () => {
    const o = origin({ onWrite: () => ({ status: 422, errors: [] }) })
    const first = await o.tab()
    first.sink.apply(edit('1', 'Server'))
    o.server.network.set('offline')
    await settle(o.clock)
    await first.client.write('note:1', edit('1', 'Local'))
    await first.client.stop()
    const second = await o.tab()
    open = [second.client]
    await settle(o.clock)
    expect(second.sink.title('1')).toBe('Local')
    o.server.network.set('online')
    await settle(o.clock)
    expect(second.client.state.deadLetters).toHaveLength(1)
    expect(second.sink.title('1')).toBe('Server')
  })

  it('leaves a room only when its last subscriber stops', async () => {
    const { server, clock, client } = await setup()
    const stopA = client.subscribe('note:1')
    const stopB = client.subscribe('note:1')
    await settle(clock)
    stopA()
    await settle(clock)
    expect(server.sent('leave')).toEqual([])
    server.push({ type: 'feed', room: 'note:1', cursor: 'c1', ops: [] })
    stopB()
    await settle(clock)
    expect(server.sent('leave')).toHaveLength(1)
    expect(server.sent('join')).toHaveLength(1)
  })

  it('puts the feed of a subscribed room in the store, through the ledger', async () => {
    const { server, clock, client, sink } = await setup()
    client.subscribe('note:1')
    await settle(clock)
    server.push({ type: 'feed', room: 'note:1', cursor: 'c1', ops: [edit('1', 'Server')] })
    await settle(clock)
    expect(sink.title('1')).toBe('Server')
  })

  it('calls the state listeners', async () => {
    const { server, clock, client } = await setup()
    const states: SyncState[] = []
    client.onChange(state => states.push(state))
    server.network.set('offline')
    await settle(clock)
    expect(states.at(-1)).toEqual(expect.objectContaining({ online: false, connection: 'offline' }))
  })
})

describe('SyncClient in two tabs', () => {
  let uninstall = () => {}
  let open: SyncClient[] = []
  beforeEach(() => (uninstall = installFakeIndexedDB()))
  afterEach(async () => {
    await Promise.all(open.map(client => client.stop()))
    open = []
    uninstall()
  })

  it('has one leader; the leader sends the writes of the follower', async () => {
    const o = origin()
    const a = await o.tab()
    const b = await o.tab()
    open = o.tabs
    await settle(o.clock)
    expect([a.client.state.leader, b.client.state.leader]).toEqual([true, false])
    await b.client.write('note:1', edit('1', 'From B'))
    await settle(o.clock)
    expect(o.server.sent('write')).toHaveLength(1)
    expect(b.client.state.queued).toBe(0)
    expect(b.sink.title('1')).toBe('From B')
  })

  it('tells the follower about a reject, so it rolls back', async () => {
    const o = origin({ onWrite: () => ({ status: 422, errors: [] }) })
    await o.tab()
    const b = await o.tab()
    open = o.tabs
    await settle(o.clock)
    const id = await b.client.write('note:1', edit('tmp-1', 'x'))
    await settle(o.clock)
    expect(b.sink.records.has('note:tmp-1')).toBe(false)
    expect(b.client.state.deadLetters.map(d => d.id)).toEqual([id])
    expect(b.client.state.errors.map(e => e.id)).toEqual([id])
  })

  it('makes the follower the leader when the leader tab closes', async () => {
    const o = origin()
    const a = await o.tab()
    const b = await o.tab()
    open = [b.client]
    await settle(o.clock)
    await a.client.stop()
    await settle(o.clock)
    expect(b.client.state.leader).toBe(true)
    await b.client.write('note:1', edit('1', 'B'))
    await settle(o.clock)
    expect(o.server.sent('write')).toHaveLength(1)
  })
})

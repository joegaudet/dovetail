// Two servers of one app on one bus (ADR 0027): the feed, the doc updates, the awareness and the
// notifications of one server go to the members of the room on the other server.
import { afterEach, describe, expect, it } from 'vitest'
import type { ClientTransport, ServerMessage } from '@dovetail-ts/protocol'
import { FakeClock, FakeHub } from '../../test-support/src/index.ts'
import {
  MemoryDocPersistence,
  MemoryNotificationStore,
  MemoryServerBus,
  createDovetailServer,
} from '../src/index.ts'
import type { BusMessage, DovetailServer, DovetailServerOptions, ServerBus } from '../src/index.ts'

/** A client of a fake hub that keeps each message in a queue. */
async function client(hub: FakeHub) {
  const transport: ClientTransport = hub.connect()
  const inbox: ServerMessage[] = []
  const waiters: ((m: ServerMessage) => void)[] = []
  transport.onMessage(m => {
    const waiter = waiters.shift()
    if (waiter) waiter(m)
    else inbox.push(m)
  })
  await transport.open()
  return {
    transport,
    send: transport.send.bind(transport),
    next: () =>
      new Promise<ServerMessage>((resolve, reject) => {
        const m = inbox.shift()
        if (m) return resolve(m)
        waiters.push(resolve)
        setTimeout(() => reject(new Error('no message')), 500)
      }),
    /** True when no message arrives in a short time. */
    quiet: async () => {
      await new Promise(r => setTimeout(r, 30))
      return inbox.length === 0
    },
  }
}

const servers: DovetailServer[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

/** One server on `bus`, with its own hub. */
function serverOn(bus: ServerBus | undefined, options: DovetailServerOptions = {}) {
  const hub = new FakeHub()
  const server = createDovetailServer({
    authenticate: token => ({ id: token ?? 'anonymous' }),
    clock: { now: () => 0, setTimeout, clearTimeout },
    onWarning: () => {},
    ...(bus ? { bus } : {}),
    ...options,
  })
  servers.push(server)
  hub.onConnection(peer => server.accept(peer))
  return { hub, server }
}

/** Two servers on one bus, with one doc store and one notification store. */
function pair(options: DovetailServerOptions = {}) {
  const bus = new MemoryServerBus()
  const shared = {
    docs: new MemoryDocPersistence(),
    notifications: new MemoryNotificationStore(),
    ...options,
  }
  return { bus, a: serverOn(bus, shared), b: serverOn(bus, shared) }
}

async function joined(hub: FakeHub, room: string, token = 'guest') {
  const c = await client(hub)
  c.send({ type: 'hello', versions: [1], token })
  const welcome = await c.next()
  c.send({ type: 'join', id: 'j', room })
  const ack = await c.next()
  return {
    ...c,
    session: welcome.type === 'welcome' ? welcome.session : '',
    cursor: ack.type === 'ack' ? ack.cursor : undefined,
  }
}

const note = (title: string) => ({
  op: 'upsert' as const,
  document: { data: { type: 'note', id: '1', attributes: { title } } },
})

const cursorOf = (message: ServerMessage) =>
  message.type === 'feed' || message.type === 'ack' ? message.cursor : undefined

describe('the feed on two servers', () => {
  it('sends a publish and a write of one server to the members on the other server', async () => {
    const { a, b } = pair()
    const onA = await joined(a.hub, 'note:1')
    const onB = await joined(b.hub, 'note:1')
    a.server.publish('note:1', note('Plan').document)
    expect(await onA.next()).toMatchObject({ type: 'feed', ops: [note('Plan')] })
    expect(await onB.next()).toMatchObject({ type: 'feed', room: 'note:1', ops: [note('Plan')] })
    onA.send({ type: 'write', id: 'w1', room: 'note:1', op: note('Plan 2') })
    expect(await onA.next()).toMatchObject({ type: 'ack', ref: 'w1' })
    expect(await onB.next()).toMatchObject({ type: 'feed', ops: [note('Plan 2')] })
    expect(await onA.quiet()).toBe(true)
    expect(await onB.quiet()).toBe(true)
  })

  it('does not keep a room for a change when it has no such room', async () => {
    const { a, b } = pair()
    await joined(a.hub, 'note:1')
    a.server.publish('note:1', note('Plan').document)
    await new Promise(r => setTimeout(r, 10))
    expect(b.server.rooms).toBe(0)
  })

  it('gives cursors that only the same server can replay', async () => {
    const { a, b } = pair()
    const onA = await joined(a.hub, 'note:1')
    const onB = await joined(b.hub, 'note:1')
    a.server.publish('note:1', note('v1').document)
    const fromB = cursorOf(await onB.next())
    expect(fromB).toMatch(/^c\d+\.[a-z0-9]+$/)
    expect(cursorOf(await onA.next())).not.toBe(fromB)
    a.server.publish('note:1', note('v2').document)
    await onA.next()
    await onB.next()
    // The same server replays after its own cursor.
    onB.send({ type: 'join', id: 'j2', room: 'note:1', since: fromB })
    expect(await onB.next()).toMatchObject({ type: 'ack', ref: 'j2' })
    expect(await onB.next()).toMatchObject({ type: 'feed', ops: [note('v2')] })
    // The other server cannot know which changes came after it: the client loads the room again.
    onA.send({ type: 'join', id: 'j3', room: 'note:1', since: fromB })
    expect(await onA.next()).toMatchObject({ type: 'ack', ref: 'j3', reset: true })
    expect(await onA.quiet()).toBe(true)
  })

  it('keeps the cursors of a server with no bus as they are', async () => {
    const { server } = serverOn(undefined)
    expect(server.publish('note:1', note('v1').document)).toBe('c1')
  })
})

describe('the doc updates and the awareness on two servers', () => {
  it('relays a doc update with its origin, and a sync on the other server loads it', async () => {
    const { a, b } = pair()
    const onA = await joined(a.hub, 'note:1')
    const onB = await joined(b.hub, 'note:1')
    onA.send({ type: 'doc-update', room: 'note:1', doc: 'body', update: 'AAEC' })
    expect(await onB.next()).toEqual({
      type: 'doc-update',
      room: 'note:1',
      doc: 'body',
      update: 'AAEC',
      origin: onA.session,
    })
    onB.send({ type: 'doc-sync', room: 'note:1', doc: 'body', step: 1, stateVector: '' })
    expect(await onB.next()).toMatchObject({ type: 'doc-sync', step: 2, update: 'AAEC' })
    expect(await onA.quiet()).toBe(true)
  })

  it('relays a server write to the members on the other server, with the server origin', async () => {
    const { a, b } = pair()
    const onB = await joined(b.hub, 'note:1')
    await a.server.writeDoc('note:1', 'body', new Uint8Array([0, 1, 2]))
    expect(await onB.next()).toEqual({
      type: 'doc-update',
      room: 'note:1',
      doc: 'body',
      update: 'AAEC',
      origin: 'server',
    })
  })

  it('relays an awareness state and its removal at a leave', async () => {
    const { a, b } = pair()
    const onA = await joined(a.hub, 'note:1')
    const onB = await joined(b.hub, 'note:1')
    onA.send({ type: 'awareness', room: 'note:1', state: { typing: true } })
    expect(await onB.next()).toEqual({
      type: 'awareness',
      room: 'note:1',
      clientId: onA.session,
      state: { typing: true },
    })
    onA.send({ type: 'leave', id: 'l1', room: 'note:1' })
    expect(await onB.next()).toEqual({
      type: 'awareness',
      room: 'note:1',
      clientId: onA.session,
      state: null,
    })
  })

  it('removes the state of a client of a server that stopped with no word, after the timeout', async () => {
    const bus = new MemoryServerBus()
    let down = false
    const cut: ServerBus = {
      publish: message => (down ? undefined : bus.publish(message)),
      subscribe: listener => bus.subscribe(listener),
    }
    const clock = new FakeClock()
    const a = serverOn(cut)
    const b = serverOn(bus, { clock, awarenessTimeout: 1000 })
    const onA = await joined(a.hub, 'note:1')
    const onB = await joined(b.hub, 'note:1')
    onA.send({ type: 'awareness', room: 'note:1', state: { typing: true } })
    expect(await onB.next()).toMatchObject({ clientId: onA.session, state: { typing: true } })
    // Server A stops, and its removal never comes to the bus.
    down = true
    a.server.close()
    clock.tick(999)
    expect(await onB.quiet()).toBe(true)
    clock.tick(1)
    expect(await onB.next()).toEqual({
      type: 'awareness',
      room: 'note:1',
      clientId: onA.session,
      state: null,
    })
  })
})

describe('the notifications on two servers', () => {
  it('sends a notification and a mark read to the tabs of the user on each server', async () => {
    const { a, b } = pair()
    const tabA = await joined(a.hub, 'user:u2', 'u2')
    const tabB = await joined(b.hub, 'user:u2', 'u2')
    const n = await a.server.notify('u2', {
      id: 'n1',
      verb: 'commented',
      actor: { type: 'user', id: 'u1' },
      target: { type: 'note', id: '7' },
    })
    await tabA.next()
    expect(await tabB.next()).toMatchObject({
      room: 'user:u2',
      ops: [{ document: { data: { type: 'notification', id: 'n1' } } }],
    })
    const readAt = '2026-12-06T10:00:00.000Z'
    tabB.send({
      type: 'write',
      id: 'w1',
      room: 'user:u2',
      op: { op: 'upsert', document: { data: { ...n, attributes: { ...n.attributes, readAt } } } },
    })
    expect(await tabB.next()).toMatchObject({ type: 'ack', ref: 'w1' })
    expect(await tabA.next()).toMatchObject({
      ops: [{ document: { data: { id: 'n1', attributes: { readAt } } } }],
    })
  })
})

describe('the bus', () => {
  it('skips the messages of the server itself', async () => {
    const { a } = pair()
    const onA = await joined(a.hub, 'note:1')
    a.server.publish('note:1', note('Plan').document)
    expect(await onA.next()).toMatchObject({ type: 'feed' })
    expect(await onA.quiet()).toBe(true)
  })

  it('sends a failure of the bus to onError, and the local members get the change', async () => {
    const errors: unknown[] = []
    const failing: ServerBus = {
      publish: () => Promise.reject(new Error('the bus is down')),
      subscribe: () => () => {},
    }
    const { hub, server } = serverOn(failing, { onError: error => errors.push(error) })
    const c = await joined(hub, 'note:1')
    server.publish('note:1', note('Plan').document)
    expect(await c.next()).toMatchObject({ type: 'feed' })
    await new Promise(r => setTimeout(r, 0))
    expect(errors).toEqual([new Error('the bus is down')])
  })

  it('sends a message of another server that is not valid to onError', async () => {
    const bus = new MemoryServerBus()
    const errors: unknown[] = []
    const { hub } = serverOn(bus, { onError: error => errors.push(error) })
    const c = await joined(hub, 'note:1')
    const bad = { type: 'feed', server: 'other', room: 'note:1', ops: [{ op: 'drop' }] }
    await bus.publish(bad as unknown as BusMessage)
    await new Promise(r => setTimeout(r, 0))
    expect(errors).toHaveLength(1)
    expect(await c.quiet()).toBe(true)
  })

  it('gives its bus, and leaves the SSE frames to the routes (ADR 0028)', async () => {
    const bus = new MemoryServerBus()
    const errors: unknown[] = []
    const { server } = serverOn(bus, { onError: error => errors.push(error) })
    expect(server.bus).toBe(bus)
    expect(createDovetailServer().bus).toBeUndefined()
    await bus.publish({ type: 'frame', server: 'other', connection: 'c', auth: '', text: '{}' })
    await new Promise(r => setTimeout(r, 0))
    expect(errors).toEqual([])
  })

  it('stops listening at close', async () => {
    const bus = new MemoryServerBus()
    const { server } = serverOn(bus)
    expect(bus.listeners).toBe(1)
    server.close()
    expect(bus.listeners).toBe(0)
  })

  it('gives each message to each listener in order, and stops a listener', async () => {
    const bus = new MemoryServerBus()
    const got: string[] = []
    const room = (m: BusMessage) => ('room' in m ? m.room : '')
    const stop = bus.subscribe(m => got.push(`1:${room(m)}`))
    bus.subscribe(m => got.push(`2:${room(m)}`))
    const message = (room: string): BusMessage => ({ type: 'feed', server: 's', room, ops: [] })
    await bus.publish(message('a'))
    await bus.publish(message('b'))
    stop()
    await bus.publish(message('c'))
    expect(got).toEqual(['1:a', '2:a', '1:b', '2:b', '2:c'])
  })
})

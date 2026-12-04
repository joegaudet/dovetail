// A test world: a real Dovetail server on a FakeHub, with a FakeClock, and tabs that each have a
// connection, a sync client and a notification inbox.
import { Connection, SyncClient, WriteQueue, openDovetailDB } from '@dovetail-ts/core'
import type { ChannelLike, LockManagerLike } from '@dovetail-ts/core'
import { createDovetailServer, dovetailRoutes } from '@dovetail-ts/server'
import type { DovetailServer } from '@dovetail-ts/server'
import type {
  ClientMessage,
  JsonApiDocument,
  ServerTransport,
  StoreOp,
} from '@dovetail-ts/protocol'
import { FakeClock, FakeHub, NetworkSwitch } from '@dovetail-ts/test-support'
import { NotificationInbox } from '../src/inbox.ts'
import type { InboxOptions } from '../src/inbox.ts'

/** Runs the promise jobs, the IndexedDB requests and the due timers until nothing more happens. */
export async function settle(clock: FakeClock, ms = 0): Promise<void> {
  for (let i = 0; i < 30; i++) {
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    clock.tick(0)
  }
  if (ms > 0) {
    clock.tick(ms)
    await settle(clock)
  }
}

/** The Web Locks of one origin, in memory. The first tab gets the lock and keeps it. */
class Locks implements LockManagerLike {
  #held = new Set<string>()
  #waiting = new Map<string, (() => void)[]>()

  async request(name: string, callback: (lock: unknown) => Promise<void>): Promise<void> {
    if (this.#held.has(name)) {
      await new Promise<void>(resolve =>
        this.#waiting.set(name, [...(this.#waiting.get(name) ?? []), resolve]),
      )
    }
    this.#held.add(name)
    try {
      await callback({ name })
    } finally {
      const next = this.#waiting.get(name)?.shift()
      if (next) next()
      else this.#held.delete(name)
    }
  }
}

/** The BroadcastChannels of one origin, in memory. */
class Channels {
  #all = new Set<{ deliver(data: unknown): void }>()

  channel(): ChannelLike {
    const listeners = new Set<(event: MessageEvent) => void>()
    const all = this.#all
    const self = {
      deliver: (data: unknown) => {
        for (const listener of [...listeners]) listener(new MessageEvent('message', { data }))
      },
    }
    all.add(self)
    return {
      postMessage(data: unknown) {
        for (const other of all) {
          if (other !== self) queueMicrotask(() => other.deliver(structuredClone(data)))
        }
      },
      addEventListener: (_type, listener) => listeners.add(listener),
      close: () => all.delete(self),
    }
  }
}

export interface Tab {
  inbox: NotificationInbox
  client: SyncClient
  connection: Connection
  stop(): void
}

/** One origin: a server with the user `u1` (token `t1`), and the tabs of that user. */
export function world() {
  const clock = new FakeClock(Date.parse('2026-12-03T10:00:00.000Z'))
  const network = new NetworkSwitch()
  const hub = new FakeHub({ clock, network })
  const server: DovetailServer = createDovetailServer({
    authenticate: async token => (token === 't1' ? { id: 'u1' } : null),
    clock,
  })
  const peers = new Set<ServerTransport>()
  /** Each message that a client sent to the server. */
  const received: ClientMessage[] = []
  hub.onConnection(peer => {
    peers.add(peer)
    peer.onMessage(message => received.push(message))
    server.accept(peer)
  })
  const routes = dovetailRoutes(server)
  const locks = new Locks()
  const channels = new Channels()
  const tabs: Tab[] = []

  /** The HTTP routes of the server, as a fetch. */
  const fetch = (path: string, init?: RequestInit) =>
    Promise.resolve(routes.fetch(new Request(`http://dovetail.test${path}`, init)))

  /** Sends a notification to `u1`. Each one is one second newer than the one before. */
  async function notify(verb = 'commented', target = 'note-1', actor = 'u2') {
    clock.tick(1000)
    return server.notify('u1', {
      verb,
      actor: { type: 'user', id: actor },
      target: { type: 'note', id: target },
    })
  }

  /**
   * Sends a feed of `ops` for `room` to each open client, as a hostile or old server can. The
   * frame does not go through the checks of the Dovetail server.
   */
  function rawFeed(room: string, ops: StoreOp[]): void {
    for (const peer of peers) {
      if (peer.isOpen) peer.send({ type: 'feed', room, cursor: 'c999', ops })
    }
  }

  /** An upsert op of `document`. */
  const upsert = (document: JsonApiDocument): StoreOp => ({ op: 'upsert', document })

  async function tab(options: Partial<InboxOptions> = {}): Promise<Tab> {
    const connection = new Connection({
      transport: () => hub.connect(),
      getToken: () => 't1',
      clock,
      network,
      random: () => 1,
      backoff: { base: 100, max: 1000 },
    })
    const inbox = new NotificationInbox({
      userId: 'u1',
      fetch,
      getToken: () => 't1',
      now: () => clock.now(),
      ...options,
    })
    const client = new SyncClient({
      connection,
      sink: inbox.sink(),
      queue: new WriteQueue(await openDovetailDB()),
      locks,
      channel: channels.channel(),
      clock,
      random: () => 1,
    })
    await client.start()
    connection.connect()
    const disconnect = inbox.connect(client)
    const opened: Tab = {
      inbox,
      client,
      connection,
      stop() {
        disconnect()
        client.stop()
        connection.close()
      },
    }
    tabs.push(opened)
    await settle(clock)
    return opened
  }

  return { clock, network, hub, server, fetch, notify, rawFeed, upsert, received, tab, tabs }
}

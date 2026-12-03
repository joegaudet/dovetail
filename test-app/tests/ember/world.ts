// An in-page Dovetail world for the render tests: the real server core on a FakeHub, and the
// `dovetail` service of the test app on it. A second user is plain core code on the same hub.
import type Owner from '@ember/owner'
import { Connection, DocSession, LOCAL_LOCKS, PresenceRoom } from '@dovetail-ts/core'
import { MemoryDocStorage } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { NetworkSignal, PresenceUser, StoreSink } from '@dovetail-ts/core'
import { LiveDoc } from '@dovetail-ts/ember'
import type { DovetailService, PresenceTimings } from '@dovetail-ts/ember'
import type { StoreOp } from '@dovetail-ts/protocol'
import { FakeHub, NetworkSwitch } from '@dovetail-ts/test-support'
import { configure } from '@harnessed-ts/core'
// The test app does not depend on @dovetail-ts/server, and its main entry loads the Node HTTP
// code. The server core itself runs in a browser, so the tests import its source.
import { createDovetailServer } from '../../../packages/server/src/server.ts'
import type { DovetailServerOptions } from '../../../packages/server/src/server.ts'

export const ana: PresenceUser = { id: 'u1', name: 'Ana', color: '#1d4ed8' }
export const ben: PresenceUser = { id: 'u2', name: 'Ben', color: '#b91c1c' }

/** A store sink that keeps nothing. The render tests look at the queue, not at the store. */
const sink: StoreSink = { apply: (_op: StoreOp) => {} }

let worlds = 0

/**
 * The messages go through the hub and the server after the render, so each `should` check
 * tries again until it passes or the time ends. The shared test helper does not turn this on.
 */
export function setupRetries(hooks: NestedHooks): void {
  hooks.beforeEach(() => configure({ retryAssertions: true }))
  hooks.afterEach(() => configure({ retryAssertions: false }))
}

export interface WorldOptions {
  server?: DovetailServerOptions
  /**
   * The network signal of the client. The default is the switch of the hub, so `offline()`
   * makes the state `offline`. `ALWAYS_ONLINE` keeps the client in `reconnecting`.
   */
  clientNetwork?: NetworkSignal
}

export function world(options: WorldOptions = {}) {
  const network = new NetworkSwitch()
  const hub = new FakeHub({ network })
  const server = createDovetailServer(options.server ?? {})
  hub.onConnection(peer => server.accept(peer))
  const clientNetwork = options.clientNetwork ?? network
  const dbName = `dovetail-test-${Date.now()}-${++worlds}`
  const cleanups: (() => void)[] = []

  return {
    network,
    hub,
    server,
    dbName,
    /** Configures the `dovetail` service of `owner` for `user`, and waits until it is ready. */
    async configure(
      owner: Owner,
      user: PresenceUser = ana,
      presence: PresenceTimings = {},
      storeSink: StoreSink = sink,
    ): Promise<DovetailService> {
      const dovetail = owner.lookup('service:dovetail') as DovetailService
      await dovetail.configure({
        transport: () => hub.connect(),
        user,
        sink: storeSink,
        dbName,
        connection: { network: clientNetwork },
        sync: { locks: LOCAL_LOCKS, channel: undefined },
        presence,
      })
      return dovetail
    },
    /** A second user in the same page: a plain connection and a presence room. */
    peer(user: PresenceUser, room: string, timings: PresenceTimings = {}) {
      const connection = new Connection({ transport: () => hub.connect(), network: clientNetwork })
      connection.connect()
      const presence = new PresenceRoom({ ...timings, connection, room, user })
      cleanups.push(() => {
        presence.destroy()
        connection.close()
      })
      return { connection, presence }
    },
    /** A second user with a Yjs document of `room`, on its own connection. */
    peerDoc(room: string): LiveDoc {
      const connection = new Connection({ transport: () => hub.connect(), network: clientNetwork })
      connection.connect()
      const handle = yjsEngine().create()
      const doc = new LiveDoc(room, handle, () =>
        Promise.resolve(
          new DocSession({
            connection,
            room,
            doc: 'body',
            handle,
            storage: new MemoryDocStorage(),
          }),
        ),
      )
      cleanups.push(() => {
        void doc.destroy()
        connection.close()
      })
      return doc
    },
    destroy() {
      for (const cleanup of cleanups.splice(0)) cleanup()
      server.close()
    },
  }
}

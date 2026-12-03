// An in-memory Dovetail world for the integration tests: the real server core on a FakeHub, and
// connections that use the hub. The integrations package does not depend on the server, so the
// tests import its source.
import { Connection } from '@dovetail-ts/core'
import type { ConnectionOptions } from '@dovetail-ts/core'
import { createDovetailServer } from '../../server/src/server.ts'
import type { DovetailServerOptions } from '../../server/src/server.ts'
import { FakeHub, NetworkSwitch } from '../../test-support/src/index.ts'

/** Waits until `condition` is true. Fails after 2000 macrotasks. */
export async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 2000; i++) {
    if (condition()) return
    await new Promise<void>(resolve => setImmediate(resolve))
  }
  throw new Error('The condition did not become true.')
}

export function world(options: DovetailServerOptions = {}) {
  const network = new NetworkSwitch()
  const hub = new FakeHub({ network })
  const server = createDovetailServer(options)
  hub.onConnection(peer => server.accept(peer))
  const connections: Connection[] = []
  return {
    network,
    hub,
    server,
    /** A new connection on the hub. It does not connect until `connect()`. */
    connection(extra: Partial<ConnectionOptions> = {}): Connection {
      const connection = new Connection({
        transport: () => hub.connect(),
        network,
        heartbeatInterval: 0,
        ...extra,
      })
      connections.push(connection)
      return connection
    },
    close(): void {
      for (const connection of connections) connection.close()
    },
  }
}

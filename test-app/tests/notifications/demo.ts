// An in-page Dovetail server for the notification stories and render tests: a real server on a
// FakeHub, a SyncClient and a NotificationInbox for the user `u1`. With a FakeClock, time moves
// only when a test moves it. Without one, the demo uses the real timers.
import { Connection, LOCAL_LOCKS, SyncClient, WriteQueue, openDovetailDB } from '@dovetail-ts/core'
import { NOTIFICATION_TYPE } from '@dovetail-ts/protocol'
import type { NotificationResource } from '@dovetail-ts/protocol'
import { NotificationInbox } from '@dovetail-ts/notifications'
import type { InboxOptions } from '@dovetail-ts/notifications'
import { FakeHub, NetworkSwitch } from '@dovetail-ts/test-support'
import type { FakeClock } from '@dovetail-ts/test-support'
// shortcut: test-app has no dependency on @dovetail-ts/server, so the demo imports its source;
// use the package name when the maintainer adds the dependency.
import { createDovetailServer } from '../../../packages/server/src/server.ts'

/** A notification that is on the server before the demo starts. */
export interface Seed {
  verb: string
  actor: string
  target: string
  /** The age of the notification in minutes. */
  minutesAgo: number
  read?: boolean
}

export interface DemoOptions {
  clock?: FakeClock
  seed?: Seed[]
  /** The options of the inbox, as `pageSize` or `describe`. */
  inbox?: Partial<InboxOptions>
  /** True: each HTTP request fails with a 500. */
  failHttp?: boolean
}

/** The names of the demo users. */
export const NAMES: Record<string, string> = { u2: 'Ana', u3: 'Bo', u4: 'Cy' }

let count = 0

/** Starts a demo. The inbox is there at once; `ready` resolves when the client is connected. */
export function demo(options: DemoOptions = {}) {
  const clock = options.clock
  const now = () => (clock ? clock.now() : Date.now())
  const network = new NetworkSwitch()
  const hub = new FakeHub({ network, ...(clock ? { clock } : {}) })
  const server = createDovetailServer({
    authenticate: token => Promise.resolve(token === 't1' ? { id: 'u1' } : null),
    ...(clock ? { clock } : {}),
  })
  hub.onConnection(peer => server.accept(peer))
  const http = { fail: options.failHttp ?? false }

  /** The HTTP routes of the server (`dovetailRoutes`), for the user `u1`. */
  async function fetch(url: string, init?: RequestInit): Promise<Response> {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    if (http.fail) return new Response('', { status: 500 })
    const { pathname, searchParams } = new URL(url, 'http://dovetail.test')
    if (init?.method === 'POST' && pathname === '/notifications/read-all') {
      return json({ meta: { updated: await server.markAllRead('u1') } })
    }
    const before = searchParams.get('before')
    const filter = searchParams.get('filter') as 'all' | 'unread'
    const page = await server.notifications.list('u1', {
      filter,
      limit: Number(searchParams.get('limit')),
      ...(before ? { before } : {}),
    })
    const unread = await server.notifications.unreadCount('u1')
    return json({ data: page.data, meta: { next: page.next, unread } })
  }

  const inbox = new NotificationInbox({
    userId: 'u1',
    fetch,
    getToken: () => 't1',
    now,
    describe: n => `${NAMES[n.actor.id] ?? n.actor.id} ${n.verb} on ${n.target.id}`,
    ...options.inbox,
  })
  const connection = new Connection({
    transport: () => hub.connect(),
    getToken: () => 't1',
    network,
    random: () => 1,
    backoff: { base: 100, max: 1000 },
    ...(clock ? { clock } : {}),
  })
  let stopInbox = () => {}
  let client: SyncClient | undefined

  // The memory store lists in the order of `add`, so the store gets the oldest seed first.
  const seeds = [...(options.seed ?? [])].sort((a, b) => b.minutesAgo - a.minutesAgo)
  const seeded = Promise.all(
    seeds.map((seed, index) => {
      const at = new Date(now() - seed.minutesAgo * 60_000).toISOString()
      const resource: NotificationResource = {
        type: NOTIFICATION_TYPE,
        id: `seed-${index}`,
        attributes: {
          verb: seed.verb,
          createdAt: at,
          readAt: seed.read ? at : null,
          seenAt: null,
          archivedAt: null,
        },
        relationships: {
          actor: { data: { type: 'user', id: seed.actor } },
          target: { data: { type: 'note', id: seed.target } },
        },
      }
      return server.notifications.add('u1', resource)
    }),
  )

  const ready = (async () => {
    await seeded
    client = new SyncClient({
      connection,
      sink: inbox.sink(),
      queue: new WriteQueue(await openDovetailDB(`dovetail-notifications-${++count}-${now()}`)),
      locks: LOCAL_LOCKS,
      channel: undefined,
      random: () => 1,
      ...(clock ? { clock } : {}),
    })
    await client.start()
    connection.connect()
    stopInbox = inbox.connect(client)
    return client
  })()

  return {
    inbox,
    server,
    network,
    http,
    ready,
    /** The sync client, after `ready`. */
    get client(): SyncClient {
      if (!client) throw new Error('demo: wait for ready')
      return client
    },
    /** Sends a live notification to `u1`. */
    notify(verb: string, actor = 'u2', target = 'note-1') {
      clock?.tick(1000)
      return server.notify('u1', {
        verb,
        actor: { type: 'user', id: actor },
        target: { type: 'note', id: target },
      })
    },
    stop() {
      stopInbox()
      client?.stop()
      connection.close()
    },
  }
}

/** Runs the timers of `clock`, the promise jobs and the IndexedDB requests until all is done. */
export async function settle(clock: FakeClock, ms = 0): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    clock.tick(0)
  }
  if (ms > 0) {
    clock.tick(ms)
    await settle(clock)
  }
}

// The model of the live demo of the marketing page (M9). Two users (Ana and Ben) share one
// in-page server (`inPageServer`), with no network. Each user has an own client: a connection
// with an own online switch, a sync client with an own write queue, the shared note (a Yjs
// document), a presence room and a notification inbox. A comment is a store write, so it goes
// through the optimistic ledger and the offline queue. The server tells the other user.
import { tracked } from '@glimmer/tracking'
import {
  Connection,
  DocSession,
  LOCAL_LOCKS,
  PresenceRoom,
  SyncClient,
  WriteQueue,
  openDovetailDB,
} from '@dovetail-ts/core'
import type {
  DovetailDB,
  NetworkSignal,
  PresenceUser,
  StoreSink,
  SyncState,
} from '@dovetail-ts/core'
import { MemoryDocStorage } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { LiveDoc, LivePresence, connectionStatus } from '@dovetail-ts/ember'
import type { ConnectionStatus } from '@dovetail-ts/ember'
import { NotificationInbox } from '@dovetail-ts/notifications'
import { userRoom } from '@dovetail-ts/protocol'
import type { ClientTransport, StoreOp } from '@dovetail-ts/protocol'
import { inPageServer } from '@dovetail-ts/server/browser'
import type { DovetailServer } from '@dovetail-ts/server/browser'

/** The room of the shared note. Its store feed has the comments. */
export const NOTE_ROOM = 'note:1'
/** The presence room of the pointers, the avatars and the typing indicator. */
const PEOPLE_ROOM = 'note:1:people'
/** The rooms that each demo user may join and write. */
const DEMO_ROOMS = [NOTE_ROOM, PEOPLE_ROOM]
/** The longest comment that the server keeps. */
const MAX_COMMENT = 280

// Dark colors, so the white names on the pointers and the carets have enough contrast.
export const ANA: PresenceUser = { id: 'u1', name: 'Ana', color: '#1d4ed8' }
export const BEN: PresenceUser = { id: 'u2', name: 'Ben', color: '#b91c1c' }
const USERS = [ANA, BEN]
const nameOf = (id: string) => USERS.find(user => user.id === id)?.name ?? id

export interface Comment {
  id: string
  author: string
  body: string
}

/** The online switch of one pane. Offline, the connection of the pane closes its transport. */
class PaneNetwork implements NetworkSignal {
  isOnline = true
  #listeners = new Set<() => void>()

  set(online: boolean): void {
    if (this.isOnline === online) return
    this.isOnline = online
    for (const listener of [...this.#listeners]) listener()
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

/** Resolves when the database `name` is deleted, or when the browser cannot delete it now. */
function deleteDatabase(name: string): Promise<void> {
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = request.onerror = request.onblocked = () => resolve()
  })
}

/** The HTTP routes of the server (`dovetailRoutes`) for one user, with no network. */
function routes(server: DovetailServer, userId: string) {
  return async (url: string, init?: RequestInit): Promise<Response> => {
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    const { pathname, searchParams } = new URL(url, 'http://dovetail.demo')
    if (init?.method === 'POST' && pathname === '/notifications/read-all') {
      return json({ meta: { updated: await server.markAllRead(userId) } })
    }
    const before = searchParams.get('before')
    const page = await server.notifications.list(userId, {
      filter: searchParams.get('filter') === 'unread' ? 'unread' : 'all',
      limit: Number(searchParams.get('limit')) || 20,
      ...(before ? { before } : {}),
    })
    const unread = await server.notifications.unreadCount(userId)
    return json({ data: page.data, meta: { next: page.next, unread } })
  }
}

/** One user of the demo, with an own client. */
export class DemoPane {
  readonly user: PresenceUser
  readonly connection: Connection
  readonly doc: LiveDoc
  readonly presence: LivePresence
  readonly inbox: NotificationInbox
  /** Resolves with the sync client when the pane is connected. */
  readonly ready: Promise<SyncClient>
  @tracked online = true
  @tracked comments: Comment[] = []
  @tracked sync: SyncState | undefined
  readonly #network = new PaneNetwork()
  #client: SyncClient | undefined
  #db: DovetailDB | undefined
  #stops: (() => void)[] = []

  constructor(
    user: PresenceUser,
    server: DovetailServer,
    connect: () => ClientTransport,
    dbName: string,
  ) {
    this.user = user
    this.connection = new Connection({
      transport: connect,
      getToken: () => user.id,
      network: this.#network,
      backoff: { base: 100, max: 1000 },
    })
    const handle = yjsEngine().create()
    const { connection } = this
    this.doc = new LiveDoc(NOTE_ROOM, handle, () =>
      Promise.resolve(
        new DocSession({
          connection,
          room: NOTE_ROOM,
          doc: 'body',
          handle,
          storage: new MemoryDocStorage(),
        }),
      ),
    )
    this.presence = new LivePresence(
      PEOPLE_ROOM,
      new PresenceRoom({ connection, room: PEOPLE_ROOM, user }),
    )
    this.inbox = new NotificationInbox({
      userId: user.id,
      fetch: routes(server, user.id),
      getToken: () => user.id,
      describe: item => {
        const body = item.resource.attributes['body']
        const who = nameOf(item.actor.id)
        return typeof body === 'string' ? `${who} ${item.verb}: ${body}` : `${who} ${item.verb}`
      },
    })
    this.ready = this.#start(dbName)
  }

  async #start(dbName: string): Promise<SyncClient> {
    const db = await openDovetailDB(dbName)
    this.#db = db
    const client = new SyncClient({
      connection: this.connection,
      sink: this.inbox.sink(this.#comments),
      queue: new WriteQueue(db),
      // Two clients in one page: each one needs an own leader lock, and no tab channel.
      locks: LOCAL_LOCKS,
      lockName: `dovetail-demo-${this.user.id}`,
      channel: undefined,
    })
    this.#client = client
    this.#stops.push(client.onChange(state => (this.sync = state)))
    await client.start()
    this.sync = client.state
    this.#stops.push(client.subscribe(NOTE_ROOM))
    this.connection.connect()
    this.#stops.push(this.inbox.connect(client))
    return client
  }

  /** The comments of the note, as the store of this pane has them. */
  readonly #comments: StoreSink = {
    apply: (op: StoreOp) => {
      if (op.op === 'delete') {
        this.comments = this.comments.filter(c => c.id !== op.ref.id)
        return
      }
      const data = op.document.data
      if (!data || Array.isArray(data) || data.type !== 'comment') return
      const { body, author } = data.attributes ?? {}
      if (typeof body !== 'string' || typeof author !== 'string') return
      const comment = { id: data.id, author: nameOf(author), body }
      this.comments = [comment, ...this.comments.filter(c => c.id !== data.id)]
    },
  }

  /** What the connection badge shows. */
  get status(): ConnectionStatus {
    return this.sync ? connectionStatus(this.sync.connection, this.sync.online) : 'connecting'
  }

  /** The writes of this pane that wait in the queue. */
  get queued(): number {
    return this.sync?.queued ?? 0
  }

  /** Takes the pane online or offline. Only this pane changes. */
  setOnline = (online: boolean): void => {
    this.online = online
    this.#network.set(online)
  }

  /** Call it at each keystroke in the note. */
  typing = (): void => this.presence.typing()

  /** Adds a comment: an optimistic store write, which queues when the pane is offline. */
  comment = async (body: string): Promise<void> => {
    const text = body.trim().slice(0, MAX_COMMENT)
    if (!text) return
    const client = await this.ready
    await client.write(NOTE_ROOM, {
      op: 'upsert',
      document: {
        data: {
          type: 'comment',
          id: globalThis.crypto.randomUUID(),
          attributes: { body: text, author: this.user.id },
        },
      },
    })
  }

  async destroy(): Promise<void> {
    await this.ready.catch(() => undefined)
    for (const stop of this.#stops.splice(0)) stop()
    this.presence.destroy()
    await this.doc.destroy()
    await this.#client?.stop()
    this.connection.close()
    this.#db?.close()
    if (this.#db) await deleteDatabase(this.#db.name)
  }
}

export interface DemoOptions {
  /** The prefix of the IndexedDB names of the panes. */
  dbPrefix?: string
  /** Gets each warning of the in-page server. Default: `console.warn`. */
  onWarning?: (message: string) => void
}

export interface Demo {
  ana: DemoPane
  ben: DemoPane
  server: DovetailServer
  /** The prefix of the IndexedDB names of the panes. */
  dbPrefix: string
  /** Resolves when both panes are connected. */
  ready: Promise<unknown>
  destroy(): Promise<void>
}

/** Starts the demo: one in-page server, and a pane for Ana and for Ben. */
export function createDemo({ dbPrefix = 'dovetail-demo', onWarning }: DemoOptions = {}): Demo {
  const page = inPageServer({
    authenticate: token => USERS.find(user => user.id === token) ?? null,
    // Each user may join and write the demo rooms, and only the own per-user room.
    authorize: (user, room) =>
      user !== null && (DEMO_ROOMS.includes(room) || room === userRoom(user.id)),
    ...(onWarning ? { onWarning } : {}),
    // A comment of one user is a notification for the other user.
    handleWrite: async ({ user, op }) => {
      const data = op.op === 'upsert' ? op.document.data : null
      if (user && data && !Array.isArray(data) && data.type === 'comment') {
        const body = data.attributes?.['body']
        const other = USERS.find(u => u.id !== user.id)
        if (other && typeof body === 'string') {
          await page.server.notify(other.id, {
            verb: 'commented',
            actor: { type: 'user', id: user.id },
            target: { type: 'note', id: '1' },
            attributes: { body: body.slice(0, MAX_COMMENT) },
          })
        }
      }
      return { ok: true }
    },
  })
  // A new name for each demo: a second tab cannot open (or delete) the databases of the first.
  // shortcut: a tab that closes before `destroy()` leaves its two small databases behind; clean
  // up old `dovetail-demo-*` databases at start if that becomes a problem.
  const id = globalThis.crypto.randomUUID()
  const ana = new DemoPane(ANA, page.server, page.connect, `${dbPrefix}-${id}-ana`)
  const ben = new DemoPane(BEN, page.server, page.connect, `${dbPrefix}-${id}-ben`)
  return {
    ana,
    ben,
    server: page.server,
    dbPrefix,
    ready: Promise.all([ana.ready, ben.ready]),
    async destroy() {
      await Promise.all([ana.destroy(), ben.destroy()])
      page.server.close()
    },
  }
}

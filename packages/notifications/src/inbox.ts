// The inbox model (ADR 0009, ADR 0016, ADR 0025). It is a plain tracked model that the store sink
// feeds: the host gives `inbox.sink(inner)` to its SyncClient, so the feed of the per-user room and
// the optimistic changes of the ledger both arrive here. The sink gets the ops of all rooms, so
// only the feed of the per-user room and the HTTP pages can add a notification. Mark read and archive are writes through the
// SyncClient, so they are optimistic and queue offline.
import { tracked } from '@glimmer/tracking'
import { NOTIFICATION_TYPE, userRoom } from '@dovetail-ts/protocol'
import type {
  NotificationResource,
  Resource,
  ResourceIdentifier,
  StoreOp,
} from '@dovetail-ts/protocol'
import type { StoreSink, SyncClient } from '@dovetail-ts/core'

/** One notification, as the UI shows it. */
export interface NotificationItem {
  id: string
  verb: string
  actor: ResourceIdentifier
  target: ResourceIdentifier
  /** An ISO 8601 date-time. */
  createdAt: string
  readAt: string | null
  archivedAt: string | null
  /** True when `readAt` has a value. */
  read: boolean
  /** The JSON:API resource, with all its attributes. */
  resource: NotificationResource
}

export interface InboxOptions {
  /** The id of the user. The inbox subscribes to the per-user room (`user:<id>`). */
  userId: string
  /**
   * Sends the HTTP requests (`GET /notifications`, `POST /notifications/read-all`). The default
   * is the global `fetch`.
   */
  fetch?: (url: string, init?: RequestInit) => Promise<Response>
  /** The base URL of the HTTP routes of the server. The default is `''` (the same origin). */
  url?: string
  /** The token of the user. The inbox sends it as `Authorization: Bearer <token>`. */
  getToken?: () => string | undefined | Promise<string | undefined>
  /** The size of a page. The default is 20. */
  pageSize?: number
  /** The clock of the read and archive times. The default is `Date.now`. */
  now?: () => number
  /** The text of a notification. The default is `<actor id> <verb> on <target type> <target id>`. */
  describe?: (item: NotificationItem) => string
}

/** `idle`, `loading` (a page or a request is in progress) or `error` (the last request failed). */
export type InboxState = 'idle' | 'loading' | 'error'

interface Page {
  data: NotificationResource[]
  meta: { next: string | null; unread: number }
}

const isNotification = (r: Resource): r is NotificationResource =>
  r.type === NOTIFICATION_TYPE && typeof r.attributes?.['verb'] === 'string'

/** `before` with the read, seen and archived times of `resource`, and no other change. */
function withTimes(
  before: NotificationResource,
  resource: NotificationResource,
): NotificationResource {
  const attributes = { ...before.attributes }
  for (const key of ['readAt', 'seenAt', 'archivedAt'] as const) {
    if (key in resource.attributes) attributes[key] = resource.attributes[key] ?? null
  }
  return { ...before, attributes }
}

function toItem(resource: NotificationResource): NotificationItem {
  const { verb, createdAt, readAt, archivedAt } = resource.attributes
  return {
    id: resource.id,
    verb,
    actor: resource.relationships.actor.data,
    target: resource.relationships.target.data,
    createdAt,
    readAt,
    archivedAt: archivedAt ?? null,
    read: readAt !== null,
    resource,
  }
}

/**
 * The notifications of one user: the loaded pages and the live feed, the unread count, and the
 * actions mark read, archive and mark all read.
 */
export class NotificationInbox {
  @tracked private records = new Map<string, NotificationResource>()
  /** The unread notifications on the server that are not loaded. */
  @tracked private hiddenUnread = 0
  /** The cursor of the next page: undefined before the first page, null after the last page. */
  @tracked private next: string | null | undefined = undefined
  @tracked state: InboxState = 'idle'
  /** The message of the last error, or undefined. */
  @tracked error: string | undefined = undefined

  readonly #options: InboxOptions
  #client: SyncClient | undefined
  #paging = false
  /** True while an op of the per-user room feed or of an HTTP page goes through the ledger. */
  #trusted = false
  #oldest: string | undefined
  #listeners = new Set<(item: NotificationItem) => void>()
  /** The request that failed last, for `retry()`. */
  #failedRequest: (() => Promise<void>) | undefined
  /** Stops the wait of an offline "mark all as read" for the connection. */
  #stopReadAll: (() => void) | undefined

  constructor(options: InboxOptions) {
    this.#options = options
  }

  /** The notifications that are not archived, the newest first. */
  get items(): NotificationItem[] {
    return [...this.records.values()]
      .filter(r => !r.attributes.archivedAt)
      .sort((a, b) => b.attributes.createdAt.localeCompare(a.attributes.createdAt))
      .map(toItem)
  }

  /** The unread items that are loaded. */
  get unreadItems(): NotificationItem[] {
    return this.items.filter(item => !item.read)
  }

  /** The number of unread notifications on the server, with the local changes. */
  get unread(): number {
    return this.unreadItems.length + this.hiddenUnread
  }

  /** True when the server has older pages. */
  get hasMore(): boolean {
    return typeof this.next === 'string'
  }

  /** True after the first page loaded. */
  get loaded(): boolean {
    return this.next !== undefined
  }

  /** The text of an item. An arrow function, so a template can call `@inbox.describe`. */
  describe = (item: NotificationItem): string =>
    this.#options.describe?.(item) ??
    `${item.actor.id} ${item.verb} on ${item.target.type} ${item.target.id}`

  /**
   * The sink to give the SyncClient. It keeps the notifications, and gives each op to `inner`
   * too (for example `storeSink(store)` of `@dovetail-ts/warp-drive`).
   */
  sink(inner?: StoreSink): StoreSink {
    return {
      apply: op => {
        this.#apply(op)
        inner?.apply(op)
      },
      peek: ref => (ref.type === NOTIFICATION_TYPE ? this.records.get(ref.id) : inner?.peek?.(ref)),
    }
  }

  /**
   * Joins the per-user room on `client`, and loads the first page. Returns a function that stops
   * it.
   */
  connect(client: SyncClient): () => void {
    this.#client = client
    const room = userRoom(this.#options.userId)
    const release = client.connection.retain(room)
    const stopFeed = client.connection.onFeed(room, message =>
      this.#trust(() => {
        for (const op of message.ops) client.ledger.receive(op)
      }),
    )
    // A reset join lost the changes after the cursor of the client (ADR 0024): load again.
    const stopReset = client.connection.onReset(room, () => void this.load())
    void this.load()
    return () => {
      stopFeed()
      stopReset()
      release()
      this.#stopReadAll?.()
      this.#stopReadAll = undefined
      if (this.#client === client) this.#client = undefined
    }
  }

  /** Calls `listener` for each new notification of the live feed. Returns a function that stops it. */
  onNotification(listener: (item: NotificationItem) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Loads the first page again. */
  load(): Promise<void> {
    return this.#page(undefined)
  }

  /** Loads the next older page. */
  async loadMore(): Promise<void> {
    if (typeof this.next === 'string') await this.#page(this.next)
  }

  /** Sends the request that failed last again, or loads the first page. */
  retry(): Promise<void> {
    const request = this.#failedRequest ?? (() => this.load())
    this.#failedRequest = undefined
    return request()
  }

  /** Marks one notification as read. Optimistic: it queues while offline. */
  async markRead(id: string): Promise<void> {
    const record = this.records.get(id)
    if (!record || record.attributes.readAt) return
    await this.#write(id, { readAt: this.#now() })
  }

  /** Archives one notification. Optimistic: it queues while offline. */
  async archive(id: string): Promise<void> {
    if (!this.records.has(id)) return
    await this.#write(id, { archivedAt: this.#now() })
  }

  /**
   * Marks each unread notification as read, with `POST /notifications/read-all`. The change shows
   * at once, and rolls back when the request fails. Offline, each loaded unread item gets a
   * queued mark read, and the request goes when the connection opens again.
   */
  async markAllRead(): Promise<void> {
    const connection = this.#client?.connection
    if (connection && !connection.isOnline) {
      const at = this.#now()
      for (const item of this.unreadItems) await this.#write(item.id, { readAt: at })
      this.hiddenUnread = 0
      this.#stopReadAll ??= connection.onStateChange(() => {
        if (!connection.isOpen) return
        this.#stopReadAll?.()
        this.#stopReadAll = undefined
        void this.markAllRead()
      })
      return
    }
    const before = this.unreadItems.map(item => item.resource)
    const hidden = this.hiddenUnread
    const at = this.#now()
    this.#receive(before.map(r => ({ ...r, attributes: { ...r.attributes, readAt: at } })))
    this.hiddenUnread = 0
    try {
      await this.#request('POST', '/notifications/read-all')
      this.error = undefined
      this.state = 'idle'
    } catch (error) {
      this.#receive(before)
      this.hiddenUnread = hidden
      this.#failed(error, () => this.markAllRead())
    }
  }

  #now(): string {
    return new Date((this.#options.now ?? Date.now)()).toISOString()
  }

  async #write(id: string, attributes: Record<string, string>): Promise<void> {
    const client = this.#client
    const record = this.records.get(id)
    if (!client) throw new Error('NotificationInbox: call connect(client) first')
    if (!record) return
    // The smallest write that parseMessage takes: `readAt` and `seenAt` must be there, and
    // `archivedAt` can be absent. Each other field the write leaves out, so it cannot set back a
    // newer value of the server, for example an archive of another device.
    const { verb, createdAt, readAt, seenAt } = record.attributes
    const data = {
      type: record.type,
      id: record.id,
      attributes: { verb, createdAt, readAt, seenAt, ...attributes },
      relationships: record.relationships,
    }
    await client.write(userRoom(this.#options.userId), { op: 'upsert', document: { data } })
  }

  async #page(before: string | undefined): Promise<void> {
    this.state = 'loading'
    try {
      const query = new URLSearchParams({
        filter: 'all',
        limit: String(this.#options.pageSize ?? 20),
      })
      if (before) query.set('before', before)
      const page = (await (await this.#request('GET', `/notifications?${query}`)).json()) as Page
      this.#receive(page.data)
      const last = page.data.at(-1)
      if (last) this.#oldest = last.attributes.createdAt
      this.next = page.meta.next
      this.hiddenUnread = page.meta.next
        ? Math.max(0, page.meta.unread - this.unreadItems.length)
        : 0
      this.error = undefined
      this.state = 'idle'
    } catch (error) {
      this.#failed(error, () => this.#page(before))
    }
  }

  /** Puts server records through the ledger, so they rebase on the pending writes. */
  #receive(resources: NotificationResource[]): void {
    this.#paging = true
    try {
      this.#trust(() => {
        for (const data of resources) {
          const op: StoreOp = { op: 'upsert', document: { data } }
          if (this.#client) this.#client.ledger.receive(op)
          else this.#apply(op)
        }
      })
    } finally {
      this.#paging = false
    }
  }

  /** Runs `work` with the trust of the per-user room: it can add and delete notifications. */
  #trust(work: () => void): void {
    const before = this.#trusted
    this.#trusted = true
    try {
      work()
    } finally {
      this.#trusted = before
    }
  }

  /** The unread count of the server, after a change to a notification that is not loaded. */
  async #refreshCount(): Promise<void> {
    try {
      const page = (await (
        await this.#request('GET', '/notifications?filter=unread&limit=1')
      ).json()) as Page
      this.hiddenUnread = Math.max(0, page.meta.unread - this.unreadItems.length)
    } catch (error) {
      this.#failed(error, () => this.#refreshCount())
    }
  }

  async #request(method: string, path: string): Promise<Response> {
    const token = await this.#options.getToken?.()
    const fetch = this.#options.fetch ?? globalThis.fetch.bind(globalThis)
    const response = await fetch(`${this.#options.url ?? ''}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.api+json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    })
    if (!response.ok) throw new Error(`The server answered ${response.status}.`)
    return response
  }

  #failed(error: unknown, request: () => Promise<void>): void {
    this.#failedRequest = request
    this.error = error instanceof Error ? error.message : String(error)
    this.state = 'error'
  }

  #apply(op: StoreOp): void {
    const trusted = this.#trusted
    if (op.op === 'delete') {
      if (!trusted || op.ref.type !== NOTIFICATION_TYPE || !this.records.has(op.ref.id)) return
      const records = new Map(this.records)
      records.delete(op.ref.id)
      this.records = records
      return
    }
    const { data, included } = op.document
    const resources = [...(Array.isArray(data) ? data : data ? [data] : []), ...(included ?? [])]
    const records = new Map(this.records)
    const added: NotificationResource[] = []
    let changed = false
    for (const resource of resources.filter(isNotification)) {
      const before = records.get(resource.id)
      // Another room can send a notification resource too. It cannot add one.
      if (!before && !trusted) continue
      if (!before && !this.#paging && this.#isOld(resource)) {
        // A change to a notification of a page that is not loaded: only the count changes.
        void this.#refreshCount()
        continue
      }
      // Outside the trust, only the times change: the local writes, their acks and rollbacks
      // change nothing more. Another room cannot change the text of a notification.
      records.set(
        resource.id,
        trusted || !before
          ? {
              ...before,
              ...resource,
              attributes: { ...before?.attributes, ...resource.attributes },
            }
          : withTimes(before, resource),
      )
      changed = true
      if (!before && !this.#paging) added.push(resource)
    }
    if (!changed) return
    this.records = records
    for (const resource of added) {
      for (const listener of [...this.#listeners]) listener(toItem(resource))
    }
  }

  /** True when `resource` is older than the loaded pages, and older pages exist. */
  #isOld(resource: NotificationResource): boolean {
    return (
      this.hasMore && this.#oldest !== undefined && resource.attributes.createdAt < this.#oldest
    )
  }
}

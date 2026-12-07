// The persistence interfaces of the server, and their memory defaults. A host gives its own
// implementation (a database) to keep the state after a restart.
import { fromBase64, toBase64 } from '@dovetail-ts/protocol'
import type { NotificationResource } from '@dovetail-ts/protocol'

/** The stored CRDT updates of each document. The bytes are base64, and the server does not read them. */
export interface DocPersistence {
  /** Adds an update at the end of the updates of the document. */
  append(room: string, doc: string, update: string): Promise<void> | void
  /** The updates of the document, in the order of `append`. */
  load(room: string, doc: string): Promise<string[]> | string[]
  /**
   * Optional (ADR 0029). Replaces the stored updates of the document with the one update of
   * `merge` (for Yjs, `Y.mergeUpdates`), and frees their size. An update that comes during the
   * compaction stays. False when the document has one update or less, or when another compaction
   * changed the updates first. When `merge` throws, the updates stay.
   */
  compact?(
    room: string,
    doc: string,
    merge: (updates: Uint8Array[]) => Uint8Array,
  ): Promise<boolean> | boolean
}

/** A store refuses a change over its size limit. The server answers it with `too-large`. */
export class TooLargeError extends Error {}

/**
 * A DocPersistence in memory, for development and tests only. The updates go when the process
 * stops, and the documents stay until then. `maxDocBytes` (default 16 MiB of base64) limits each
 * document.
 */
export class MemoryDocPersistence implements DocPersistence {
  readonly maxDocBytes: number
  #updates = new Map<string, { list: string[]; bytes: number }>()

  constructor(options: { maxDocBytes?: number } = {}) {
    this.maxDocBytes = options.maxDocBytes ?? 16 * 1024 * 1024
  }

  append(room: string, doc: string, update: string): void {
    const key = JSON.stringify([room, doc])
    let entry = this.#updates.get(key)
    if (!entry) this.#updates.set(key, (entry = { list: [], bytes: 0 }))
    if (entry.bytes + update.length > this.maxDocBytes)
      throw new TooLargeError(`The document is larger than ${this.maxDocBytes} bytes.`)
    entry.list.push(update)
    entry.bytes += update.length
  }

  load(room: string, doc: string): string[] {
    return [...(this.#updates.get(JSON.stringify([room, doc]))?.list ?? [])]
  }

  compact(room: string, doc: string, merge: (updates: Uint8Array[]) => Uint8Array): boolean {
    const entry = this.#updates.get(JSON.stringify([room, doc]))
    if (!entry || entry.list.length < 2) return false
    const merged = toBase64(merge(entry.list.map(fromBase64)))
    entry.list = [merged]
    entry.bytes = merged.length
    return true
  }
}

/** The fields of a notification that its user can change. */
export type NotificationChanges = Partial<
  Pick<NotificationResource['attributes'], 'readAt' | 'seenAt' | 'archivedAt'>
>

export interface NotificationQuery {
  /** `all` (the default) is each notification that is not archived. `unread` has no `readAt`. */
  filter?: 'unread' | 'all' | 'archived'
  /** The `next` of the page before. */
  before?: string
  /** The size of a page. Default 20, at most 100. */
  limit?: number
}

/** One page of notifications, the newest first. `next` gets the older page, or is null. */
export interface NotificationPage {
  data: NotificationResource[]
  next: string | null
}

/** Where the notifications of each user stay (ADR 0009). */
export interface NotificationStore {
  add(userId: string, notification: NotificationResource): Promise<void>
  get(userId: string, id: string): Promise<NotificationResource | null>
  list(userId: string, query: NotificationQuery): Promise<NotificationPage>
  /** Changes the read, seen or archived time. Null when the user has no such notification. */
  update(
    userId: string,
    id: string,
    changes: NotificationChanges,
  ): Promise<NotificationResource | null>
  /** Sets `readAt` on each unread notification. Gives the notifications that changed. */
  markAllRead(userId: string, at: string): Promise<NotificationResource[]>
  unreadCount(userId: string): Promise<number>
}

const copy = (n: NotificationResource): NotificationResource => structuredClone(n)

const MATCH = {
  all: (n: NotificationResource) => !n.attributes.archivedAt,
  unread: (n: NotificationResource) => !n.attributes.archivedAt && !n.attributes.readAt,
  archived: (n: NotificationResource) => Boolean(n.attributes.archivedAt),
}

/**
 * A NotificationStore in memory, for development and tests only. The notifications go when the
 * process stops.
 */
export class MemoryNotificationStore implements NotificationStore {
  /** The notifications of each user, the oldest first. */
  #users = new Map<string, NotificationResource[]>()

  /** The users that have notifications. */
  get users(): number {
    return this.#users.size
  }

  /** The list of a user. A read does not add the user. */
  #of(userId: string): NotificationResource[] {
    return this.#users.get(userId) ?? []
  }

  async add(userId: string, notification: NotificationResource): Promise<void> {
    const list = this.#of(userId)
    this.#users.set(userId, list)
    list.push(copy(notification))
  }

  async get(userId: string, id: string): Promise<NotificationResource | null> {
    const found = this.#of(userId).find(n => n.id === id)
    return found ? copy(found) : null
  }

  async list(userId: string, query: NotificationQuery): Promise<NotificationPage> {
    const asked = Math.trunc(query.limit ?? 20)
    const limit = Number.isFinite(asked) ? Math.min(Math.max(asked, 1), 100) : 20
    let items = [...this.#of(userId)].reverse()
    if (query.before !== undefined) {
      // The cursor can be a notification that left the filter, as one that is now read.
      const at = items.findIndex(n => n.id === query.before)
      items = at === -1 ? [] : items.slice(at + 1)
    }
    items = items.filter(MATCH[query.filter ?? 'all'])
    const data = items.slice(0, limit).map(copy)
    return { data, next: items.length > limit ? (data.at(-1)?.id ?? null) : null }
  }

  async update(
    userId: string,
    id: string,
    changes: NotificationChanges,
  ): Promise<NotificationResource | null> {
    const found = this.#of(userId).find(n => n.id === id)
    if (!found) return null
    Object.assign(found.attributes, changes)
    return copy(found)
  }

  async markAllRead(userId: string, at: string): Promise<NotificationResource[]> {
    const changed = this.#of(userId).filter(MATCH.unread)
    for (const n of changed) n.attributes.readAt = at
    return changed.map(copy)
  }

  async unreadCount(userId: string): Promise<number> {
    return this.#of(userId).filter(MATCH.unread).length
  }
}

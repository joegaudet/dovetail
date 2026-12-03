// The persistence interfaces of the server, and their memory defaults. A host gives its own
// implementation (a database) to keep the state after a restart.
import type { NotificationResource } from '@dovetail-ts/protocol'

/** The stored CRDT updates of each document. The bytes are base64, and the server does not read them. */
export interface DocPersistence {
  /** Adds an update at the end of the updates of the document. */
  append(room: string, doc: string, update: string): Promise<void> | void
  /** The updates of the document, in the order of `append`. */
  load(room: string, doc: string): Promise<string[]> | string[]
}

/** A DocPersistence in memory. The updates go when the process stops. */
export class MemoryDocPersistence implements DocPersistence {
  #updates = new Map<string, string[]>()

  append(room: string, doc: string, update: string): void {
    const key = JSON.stringify([room, doc])
    this.#updates.set(key, [...(this.#updates.get(key) ?? []), update])
  }

  load(room: string, doc: string): string[] {
    return [...(this.#updates.get(JSON.stringify([room, doc])) ?? [])]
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

/** A NotificationStore in memory. The notifications go when the process stops. */
export class MemoryNotificationStore implements NotificationStore {
  /** The notifications of each user, the oldest first. */
  #users = new Map<string, NotificationResource[]>()

  #of(userId: string): NotificationResource[] {
    const list = this.#users.get(userId) ?? []
    this.#users.set(userId, list)
    return list
  }

  async add(userId: string, notification: NotificationResource): Promise<void> {
    this.#of(userId).push(copy(notification))
  }

  async get(userId: string, id: string): Promise<NotificationResource | null> {
    const found = this.#of(userId).find(n => n.id === id)
    return found ? copy(found) : null
  }

  async list(userId: string, query: NotificationQuery): Promise<NotificationPage> {
    const limit = Math.min(Math.max(query.limit ?? 20, 1), 100)
    let items = [...this.#of(userId)].reverse().filter(MATCH[query.filter ?? 'all'])
    if (query.before !== undefined) {
      const at = items.findIndex(n => n.id === query.before)
      items = at === -1 ? [] : items.slice(at + 1)
    }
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

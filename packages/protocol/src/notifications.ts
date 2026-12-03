// Notifications (ADR 0009). A notification is a JSON:API resource of type `notification`. The
// server sends it on the store feed of the per-user room, so it enters the store like any record.
import type { JsonObject, Resource, ResourceIdentifier } from './messages'
import type { Checker } from './parse'

export const NOTIFICATION_TYPE = 'notification'

const USER_ROOM_PREFIX = 'user:'

/** The per-user room of `userId`. The server sends the notifications of the user to it. */
export function userRoom(userId: string): string {
  if (userId.length === 0) throw new Error('userRoom needs a user id')
  return `${USER_ROOM_PREFIX}${userId}`
}

/** True when `room` is a per-user room. */
export function isUserRoom(room: string): boolean {
  return room.startsWith(USER_ROOM_PREFIX) && room.length > USER_ROOM_PREFIX.length
}

/** The attributes of a notification. The times are ISO 8601 date-times. */
export interface NotificationAttributes extends JsonObject {
  verb: string
  createdAt: string
  readAt: string | null
  seenAt: string | null
  archivedAt: string | null
}

/** A notification: an actor, a verb, a target, a time, and the read and seen state. */
export interface NotificationResource extends Resource {
  type: typeof NOTIFICATION_TYPE
  attributes: NotificationAttributes
  relationships: {
    actor: { data: ResourceIdentifier }
    target: { data: ResourceIdentifier }
  }
}

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

/** The notification checks of parseMessage, for a resource of type `notification`. */
export function checkNotification(
  c: Checker,
  resource: Record<string, unknown>,
  path: string,
): void {
  const attributes = c.object(resource['attributes'], `${path}.attributes`)
  c.name(attributes['verb'], `${path}.attributes.verb`)
  const dateTime = (key: string, nullable: boolean) => {
    const value = attributes[key]
    if (nullable && (value === null || (key === 'archivedAt' && value === undefined))) return
    const text = c.string(value, `${path}.attributes.${key}`)
    if (!DATE_TIME.test(text) || Number.isNaN(Date.parse(text))) {
      c.fail(`${path}.attributes.${key}`, 'must be an ISO 8601 date-time')
    }
  }
  dateTime('createdAt', false)
  dateTime('readAt', true)
  dateTime('seenAt', true)
  dateTime('archivedAt', true)
  const relationships = c.object(resource['relationships'], `${path}.relationships`)
  for (const name of ['actor', 'target']) {
    const relationship = c.object(relationships[name], `${path}.relationships.${name}`)
    c.identifier(relationship['data'], `${path}.relationships.${name}.data`)
  }
}

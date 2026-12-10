// The data of the presence and dead-letter components, as plain functions. Remote states are
// not trusted: `readPresence` of core checked them, and the components show names as text.
import { isHexColor } from '@dovetail-ts/core'
import type { PresencePointer, PresenceState, PresenceStatus } from '@dovetail-ts/core'
import type { JsonApiError, StoreOp } from '@dovetail-ts/protocol'
import { format } from './message.ts'
import type { Translate } from './i18n.ts'
import { messages } from './messages.ts'

/** One person in a room. A user with more than one client (tabs) is one person. */
export interface Person {
  id: string
  name: string
  color: string
  avatarUrl: string | undefined
  status: PresenceStatus
  /** True for the local user. */
  self: boolean
}

/** The color of a pointer when the color of the peer is not a hex color. */
export const FALLBACK_COLOR = '#6b7280'

/**
 * `color` when it is a hex color (`#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`, the rule of
 * `isHexColor` of core), or else the fallback. A remote color goes into a style, so a value such
 * as `url(...)` must not pass.
 */
export function safeColor(color: unknown): string {
  return isHexColor(color) ? color : FALLBACK_COLOR
}

/**
 * The default policy of the avatar URLs of the peers: an `https:` URL only. A relative URL
 * (for example `/ann.png`) resolves against the page, so it passes on an `https:` page.
 */
export function isSafeAvatarUrl(url: string): boolean {
  try {
    return new URL(url, globalThis.location?.href).protocol === 'https:'
  } catch {
    return false
  }
}

/** The people that the avatar stack shows, and the people of the overflow count. */
export function people(
  state: PresenceState,
  options: {
    max: number
    includeSelf: boolean
    /** True for an avatar URL that the page can load. The default is `isSafeAvatarUrl`. */
    allowAvatarUrl?: (url: string) => boolean
  },
): { visible: Person[]; hidden: Person[] } {
  const allow = options.allowAvatarUrl ?? isSafeAvatarUrl
  const byId = new Map<string, Person>()
  const add = (presence: PresenceState['self'], self: boolean) => {
    const { id, name, color, avatarUrl } = presence.user
    const known = byId.get(id)
    if (known) {
      if (presence.status === 'online') known.status = 'online'
      return
    }
    byId.set(id, {
      id,
      name,
      color: safeColor(color),
      avatarUrl: avatarUrl !== undefined && allow(avatarUrl) ? avatarUrl : undefined,
      status: presence.status,
      self,
    })
  }
  if (options.includeSelf) add(state.self, true)
  for (const peer of state.peers) {
    if (peer.user.id !== state.self.user.id || options.includeSelf) add(peer, false)
  }
  const all = [...byId.values()]
  return { visible: all.slice(0, options.max), hidden: all.slice(options.max) }
}

/** The names of the peers that type, each user once. */
export function typingNames(state: PresenceState): string[] {
  const names = new Map<string, string>()
  for (const peer of state.peers) if (peer.typing) names.set(peer.user.id, peer.user.name)
  return [...names.values()]
}

/** The initials of a name: the first letter of the first two words. */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => word[0]?.toUpperCase())
    .join('')
  return letters || '?'
}

/** A pointer position as a fraction (0 to 1) of a box, so clients with other sizes agree. */
export function relativePointer(
  clientX: number,
  clientY: number,
  box: { left: number; top: number; width: number; height: number },
): PresencePointer {
  const fraction = (value: number, size: number) =>
    size > 0 ? Math.min(1, Math.max(0, value / size)) : 0
  return { x: fraction(clientX - box.left, box.width), y: fraction(clientY - box.top, box.height) }
}

/** A short name of a write: `Save note 1`, `Delete note 2`. */
export function describeWrite(op: StoreOp, t: Translate = format): string {
  if (op.op === 'delete') return t(messages.describeDelete, { type: op.ref.type, id: op.ref.id })
  const data = op.document.data
  if (Array.isArray(data)) return t(messages.describeSaveMany, { count: data.length })
  return data
    ? t(messages.describeSave, { type: data.type, id: data.id })
    : t(messages.describeSaveEmpty)
}

/** Why the server refused a write: the detail or the title of the first error, or the status. */
export function describeError(
  status: number,
  errors: readonly JsonApiError[],
  t: Translate = format,
): string {
  const first = errors[0]
  return first?.detail ?? first?.title ?? t(messages.describeRefused, { status })
}

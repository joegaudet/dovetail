// The texts of the status components. They are plain functions, so the unit tests check each
// case without a browser. Each one takes a `Translate`; the default is the English of msgid.
import { format } from './message.ts'
import type { Translate } from './i18n.ts'
import { messages } from './messages.ts'

/** What the connection badge shows. */
export type ConnectionStatus = 'online' | 'connecting' | 'reconnecting' | 'offline'

/** The status of a connection state (`Connection.state.value`) and the online state of the device. */
export function connectionStatus(state: string, online: boolean): ConnectionStatus {
  if (!online) return 'offline'
  if (state === 'open') return 'online'
  if (state === 'reconnecting') return 'reconnecting'
  if (state === 'offline' || state === 'closed') return 'offline'
  return 'connecting'
}

const CONNECTION_LABELS = {
  online: messages.connectionOnline,
  connecting: messages.connectionConnecting,
  reconnecting: messages.connectionReconnecting,
  offline: messages.connectionOffline,
} satisfies Record<ConnectionStatus, unknown>

/** The text of the connection badge: `Online`, or `Offline · 3 queued`. */
export function connectionLabel(
  status: ConnectionStatus,
  queued: number,
  t: Translate = format,
): string {
  const label = t(CONNECTION_LABELS[status])
  return queued > 0 ? t(messages.connectionQueued, { label, count: queued }) : label
}

/** What the sync status shows. */
export type SyncStatusState = 'saved' | 'syncing' | 'offline'

/** The state and the text of the sync status, from the connection status and the queued count. */
export function syncStatus(
  status: ConnectionStatus,
  queued: number,
  t: Translate = format,
): { state: SyncStatusState; text: string } {
  if (status === 'offline') {
    const text =
      queued === 0
        ? t(messages.syncOfflineSaved)
        : t(messages.syncOfflineWaiting, { count: queued })
    return { state: 'offline', text }
  }
  if (queued === 0) return { state: 'saved', text: t(messages.syncSaved) }
  return { state: 'syncing', text: t(messages.syncSyncing, { count: queued }) }
}

/** The text of the typing indicator: `Ana is typing`, `Ana and Ben are typing`, `3 people are typing`. */
export function typingText(names: readonly string[], t: Translate = format): string {
  if (names.length === 0) return ''
  if (names.length === 1) return t(messages.typingOne, { name: names[0] })
  if (names.length === 2) return t(messages.typingTwo, { first: names[0], second: names[1] })
  return t(messages.typingMany, { count: names.length })
}

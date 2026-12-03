// The texts of the status components. They are plain functions, so the unit tests check each
// case without a browser.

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

const CONNECTION_LABELS: Record<ConnectionStatus, string> = {
  online: 'Online',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  offline: 'Offline',
}

/** The text of the connection badge: `Online`, or `Offline · 3 queued`. */
export function connectionLabel(status: ConnectionStatus, queued: number): string {
  const label = CONNECTION_LABELS[status]
  return queued > 0 ? `${label} · ${queued} queued` : label
}

/** What the sync status shows. */
export type SyncStatusState = 'saved' | 'syncing' | 'offline'

const changes = (count: number) => (count === 1 ? '1 change' : `${count} changes`)

/** The state and the text of the sync status, from the connection status and the queued count. */
export function syncStatus(
  status: ConnectionStatus,
  queued: number,
): { state: SyncStatusState; text: string } {
  if (status === 'offline') {
    const text =
      queued === 0
        ? 'Offline: all changes saved'
        : `Offline: ${changes(queued)} ${queued === 1 ? 'waits' : 'wait'}`
    return { state: 'offline', text }
  }
  if (queued === 0) return { state: 'saved', text: 'Saved' }
  return { state: 'syncing', text: `Syncing ${changes(queued)}` }
}

/** The text of the typing indicator: `Ana is typing`, `Ana and Ben are typing`, `3 people are typing`. */
export function typingText(names: readonly string[]): string {
  if (names.length === 0) return ''
  if (names.length === 1) return `${names[0]} is typing`
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing`
  return `${names.length} people are typing`
}

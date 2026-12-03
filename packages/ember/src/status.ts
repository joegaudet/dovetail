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

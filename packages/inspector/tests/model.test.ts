import { describe, expect, it } from 'vitest'
import { ALWAYS_ONLINE, Connection } from '@dovetail-ts/core'
import type { PresenceState } from '@dovetail-ts/core'
import type { SyncState } from '@dovetail-ts/core'
import { InspectorModel } from '../src/model.ts'

/** A transport that never opens, so the connection stays in `connecting`. */
const silent = () => ({
  isOpen: false,
  open: () => new Promise<void>(() => {}),
  send() {},
  close() {},
  onMessage: () => () => {},
  onClose: () => () => {},
})

const connectionFor = () =>
  new Connection({ transport: silent, network: ALWAYS_ONLINE, heartbeatInterval: 0 })

/** A sync client with the state that a test sets. */
function fakeSync(state: Partial<SyncState> = {}) {
  const listeners = new Set<(state: SyncState) => void>()
  const sync = {
    state: {
      connection: 'idle',
      online: true,
      leader: true,
      queued: 0,
      deadLetters: [],
      errors: [],
      ...state,
    } as SyncState,
    onChange(listener: (state: SyncState) => void) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    set(next: Partial<SyncState>) {
      sync.state = { ...sync.state, ...next }
      for (const listener of listeners) listener(sync.state)
    },
  }
  return sync
}

describe('InspectorModel', () => {
  it('follows the connection: its state, its history and its rooms', async () => {
    const connection = connectionFor()
    let now = 0
    const model = new InspectorModel({ connection, now: () => ++now })
    expect(model.connection?.state).toBe('idle')
    const release = connection.retain('note:1')
    connection.connect()
    expect(model.connection?.state).toBe('connecting')
    expect(model.rooms).toEqual([{ room: 'note:1', cursor: undefined, holders: 1 }])
    // A second holder sends nothing on the wire, but the count changes.
    const second = connection.retain('note:1')
    await Promise.resolve()
    expect(model.rooms).toEqual([{ room: 'note:1', cursor: undefined, holders: 2 }])
    second()
    await Promise.resolve()
    expect(model.rooms).toEqual([{ room: 'note:1', cursor: undefined, holders: 1 }])
    connection.close()
    expect(model.history).toEqual([
      { event: 'connect', from: 'idle', to: 'connecting', at: 1 },
      { event: 'close', from: 'connecting', to: 'closed', at: 2 },
    ])
    release()
    model.destroy()
    connection.connect()
    expect(model.connection?.state).toBe('closed')
    expect(model.history).toHaveLength(2)
  })

  it('takes the sync state: the queue, the dead letters and the ledger errors', () => {
    const sync = fakeSync({ queued: 2 })
    const model = new InspectorModel({ sync })
    expect(model.sync?.queued).toBe(2)
    const op = { op: 'delete' as const, ref: { type: 'note', id: '1' } }
    sync.set({ queued: 0, errors: [{ id: 'w1', op, status: 422, errors: [{ title: 'No' }] }] })
    expect(model.sync?.queued).toBe(0)
    expect(model.sync?.errors.map(error => error.id)).toEqual(['w1'])
    model.destroy()
    sync.set({ queued: 5 })
    expect(model.sync?.queued).toBe(0)
  })

  it('takes the connection and the sync client of the dovetail service', () => {
    const connection = connectionFor()
    const sync = fakeSync()
    const model = new InspectorModel({ dovetail: { connection, sync } })
    expect(model.connection?.state).toBe('idle')
    expect(model.sync).toBe(sync.state)
    model.destroy()
  })

  it('follows the peers of each presence room and the sync state of each document', () => {
    const peer = (name: string) => ({
      clientId: name,
      user: { id: name, name, color: '#123456' },
      status: 'online' as const,
      typing: false,
      pointer: null,
      extra: {},
    })
    const presenceListeners = new Set<(state: PresenceState) => void>()
    const room = {
      state: { self: peer('Ana'), peers: [] } as PresenceState,
      subscribe(listener: (state: PresenceState) => void) {
        presenceListeners.add(listener)
        return () => void presenceListeners.delete(listener)
      },
    }
    const listeners = new Set<(synced: boolean) => void>()
    const doc = {
      room: 'note:1',
      doc: 'body',
      synced: false,
      onSyncChange(listener: (synced: boolean) => void) {
        listeners.add(listener)
        return () => void listeners.delete(listener)
      },
    }
    const model = new InspectorModel({
      presence: [{ room: 'board:1', presence: room }],
      docs: [doc],
    })
    expect(model.docs).toEqual([{ room: 'note:1', doc: 'body', synced: false }])
    expect(model.presence).toEqual([{ room: 'board:1', peers: [] }])
    doc.synced = true
    for (const listener of listeners) listener(true)
    room.state = { ...room.state, peers: [peer('Ben')] }
    for (const listener of presenceListeners) listener(room.state)
    expect(model.docs).toEqual([{ room: 'note:1', doc: 'body', synced: true }])
    expect(model.presence[0]?.peers.map(p => p.user.name)).toEqual(['Ben'])
    model.destroy()
    expect(listeners.size + presenceListeners.size).toBe(0)
  })
})

// Plain inspector data for the stories: no connection and no server.
import type { InspectorSnapshot } from '@dovetail-ts/inspector'
import type { PresencePeer } from '@dovetail-ts/core'

const peer = (name: string, status: 'online' | 'away'): PresencePeer => ({
  clientId: `s-${name.toLowerCase()}`,
  user: { id: name.toLowerCase(), name, color: '#1d4ed8' },
  status,
  typing: false,
  pointer: null,
  extra: {},
})

const connection = (state: string) => ({
  state,
  attempt: state === 'open' ? 0 : 2,
  isOnline: state !== 'offline',
  session: 's-81f2',
  version: 1,
  user: { id: 'u1' },
  error: undefined,
  rooms: ['note:1', 'board:1'],
})

const sync = (queued: number) => ({
  connection: 'open',
  online: true,
  leader: true,
  queued,
  deadLetters: [],
  errors: [],
})

export const online: InspectorSnapshot = {
  connection: connection('open'),
  history: [
    { event: 'connect', from: 'idle', to: 'connecting', at: 0 },
    { event: 'opened', from: 'connecting', to: 'open', at: 120 },
  ],
  rooms: [
    { room: 'note:1', cursor: '42', holders: 2 },
    { room: 'board:1', cursor: undefined, holders: 1 },
  ],
  sync: sync(0),
  presence: [{ room: 'board:1', peers: [peer('Ben', 'online'), peer('Cy', 'away')] }],
  docs: [{ room: 'note:1', doc: 'body', synced: true }],
}

const note = {
  op: 'upsert' as const,
  document: { data: { type: 'note', id: '1', attributes: { title: '' } } },
}

export const offline: InspectorSnapshot = {
  connection: connection('offline'),
  history: [...online.history, { event: 'dropped', from: 'open', to: 'offline', at: 9000 }],
  rooms: online.rooms,
  sync: {
    ...sync(3),
    online: false,
    deadLetters: [
      {
        id: 'w1',
        seq: 1,
        room: 'note:1',
        op: note,
        dependsOn: [],
        attempts: 0,
        status: 422,
        errors: [{ title: 'Invalid', detail: 'The title is empty' }],
      },
    ],
    errors: [{ id: 'w1', op: note, status: 422, errors: [{ detail: 'The title is empty' }] }],
  },
  presence: [{ room: 'board:1', peers: [] }],
  docs: [{ room: 'note:1', doc: 'body', synced: false }],
}

export const empty: InspectorSnapshot = {
  connection: undefined,
  history: [],
  rooms: [],
  sync: undefined,
  presence: [],
  docs: [],
}

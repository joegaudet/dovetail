// The data of the Dovetail stories: plain presence states, dead letters, and a live in-page
// server for the editor stories.
import { Connection, DocSession } from '@dovetail-ts/core'
import type { DeadLetter, PresencePeer, PresenceStatus, PresenceUser } from '@dovetail-ts/core'
import { MemoryDocStorage } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { LiveDoc } from '@dovetail-ts/ember'
import type { PresenceSource } from '@dovetail-ts/ember'
import { encodeMessage, parseMessage } from '@dovetail-ts/protocol'
import type {
  ClientMessage,
  CloseInfo,
  Message,
  ServerMessage,
  Transport,
} from '@dovetail-ts/protocol'
// The test app does not depend on @dovetail-ts/server, and its main entry loads the Node HTTP
// code. The server core itself runs in a browser, so the stories import its source.
import { createDovetailServer } from '../../../../packages/server/src/server.ts'

// Dark colors, so the white names on the pointers and the carets have enough contrast.
const COLORS = ['#1d4ed8', '#b91c1c', '#047857', '#7c3aed', '#9a3412', '#0e7490', '#be185d']
const NAMES = ['Ana Lima', 'Ben Okafor', 'Cy Park', 'Di Moreau', 'Ed Silva', 'Flo Berg']

export const ana: PresenceUser = { id: 'u0', name: 'Ana Lima', color: '#1d4ed8' }
export const ben: PresenceUser = { id: 'u1', name: 'Ben Okafor', color: '#b91c1c' }

export interface PeerSpec {
  status?: PresenceStatus
  typing?: boolean
  pointer?: { x: number; y: number }
}

/** A presence with Ana as the local user, and a peer for each spec. */
export function room(...specs: PeerSpec[]): PresenceSource {
  const peers: PresencePeer[] = specs.map((spec, i) => ({
    clientId: `client-${i}`,
    user: {
      id: `u${i + 1}`,
      name: NAMES[(i + 1) % NAMES.length] ?? 'Guest',
      color: COLORS[(i + 1) % COLORS.length] ?? '#000000',
    },
    status: spec.status ?? 'online',
    typing: spec.typing ?? false,
    pointer: spec.pointer ?? null,
    extra: {},
  }))
  return {
    state: {
      self: { user: ana, status: 'online', typing: false, pointer: null, extra: {} },
      peers,
    },
  }
}

/** `count` peers, each one online. */
export const crowd = (count: number): PresenceSource =>
  room(...Array.from({ length: count }, () => ({})))

/** Two writes that the server refused. */
export const deadLetters: DeadLetter[] = [
  {
    id: 'w1',
    seq: 1,
    room: 'note:1',
    attempts: 1,
    op: { op: 'upsert', document: { data: { type: 'note', id: '1', attributes: { title: '' } } } },
    dependsOn: [],
    status: 422,
    errors: [{ title: 'Invalid', detail: 'The title is empty' }],
  },
  {
    id: 'w2',
    seq: 2,
    room: 'note:2',
    attempts: 1,
    op: { op: 'delete', ref: { type: 'note', id: '2' } },
    dependsOn: [],
    status: 403,
    errors: [],
  },
]

/**
 * One end of an in-page connection. The app code may not import `FakeHub` of the test support,
 * so the stories have this small pair. Each message goes as text through `parseMessage`, as on
 * a real wire, in a new task.
 */
class End<Out extends Message, In extends Message> implements Transport<Out, In> {
  peer: End<In, Out> | undefined
  isOpen = false
  #messages = new Set<(message: In) => void>()
  #closes = new Set<(info: CloseInfo) => void>()

  readonly #from: 'client' | 'server'
  readonly #opened: () => void

  /** `from` is the side whose messages this end gets. */
  constructor(from: 'client' | 'server', opened: () => void = () => {}) {
    this.#from = from
    this.#opened = opened
  }

  open(): Promise<void> {
    this.isOpen = true
    if (this.peer) this.peer.isOpen = true
    this.#opened()
    return Promise.resolve()
  }

  send(message: Out): void {
    if (!this.isOpen) throw new Error('The in-page transport is not open.')
    const text = encodeMessage(message)
    setTimeout(() => this.peer?.receive(text), 0)
  }

  receive(text: string): void {
    if (!this.isOpen) return
    const result = parseMessage(text, { from: this.#from })
    // parseMessage checked the side of the message, so it is a message of type `In`.
    if (result.ok) for (const listener of [...this.#messages]) listener(result.message as In)
  }

  close(code = 1000, reason = ''): void {
    for (const end of [this, this.peer]) {
      if (!end?.isOpen) continue
      end.isOpen = false
      for (const listener of [...end.#closes]) listener({ code, reason, wasClean: true })
    }
  }

  onMessage(listener: (message: In) => void): () => void {
    this.#messages.add(listener)
    return () => this.#messages.delete(listener)
  }

  onClose(listener: (info: CloseInfo) => void): () => void {
    this.#closes.add(listener)
    return () => this.#closes.delete(listener)
  }
}

/** An in-page server, and documents of one room on their own connections. */
export class LiveRoom {
  readonly server = createDovetailServer({})
  #connections: Connection[] = []
  #docs: LiveDoc[] = []

  /** A new client transport. Its server end goes to the server when it opens. */
  transport = () => {
    const server = new End<ServerMessage, ClientMessage>('client')
    const client = new End<ClientMessage, ServerMessage>('server', () => this.server.accept(server))
    client.peer = server
    server.peer = client
    return client
  }

  /** A Yjs document of `room`, synced on a new connection. */
  doc(room: string): LiveDoc {
    const connection = new Connection({ transport: this.transport })
    // The state of a connection is tracked, so it connects after the render that made it.
    void Promise.resolve().then(() => connection.connect())
    this.#connections.push(connection)
    const handle = yjsEngine().create()
    const doc = new LiveDoc(room, handle, () =>
      Promise.resolve(
        new DocSession({ connection, room, doc: 'body', handle, storage: new MemoryDocStorage() }),
      ),
    )
    this.#docs.push(doc)
    return doc
  }

  destroy(): void {
    for (const doc of this.#docs) void doc.destroy()
    for (const connection of this.#connections) connection.close()
    this.server.close()
  }
}

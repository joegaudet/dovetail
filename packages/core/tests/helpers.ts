// Shared helpers of the core tests: a small fake server on the FakeHub, and `settle`.
import type {
  ClientMessage,
  ErrorCode,
  JsonApiDocument,
  RejectMessage,
  ServerMessage,
  ServerTransport,
  StoreOp,
} from '@dovetail-ts/protocol'
import { FakeClock, FakeHub, NetworkSwitch } from '../../test-support/src/index.ts'

/**
 * Runs the promise jobs, the IndexedDB requests and the due timers of the fake clock until nothing more happens. The
 * FakeHub opens with promises, and the clock runs its timers only on `tick`.
 */
export async function settle(clock: FakeClock, ms = 0): Promise<void> {
  for (let i = 0; i < 30; i++) {
    // A real macrotask: the fake IndexedDB answers in one.
    await new Promise<void>(resolve => setImmediate(resolve))
    clock.tick(0)
  }
  if (ms > 0) {
    clock.tick(ms)
    await settle(clock)
  }
}

/** What the fake server answers to a write. */
export type WriteAnswer =
  | { ack: true; document?: JsonApiDocument }
  | Omit<RejectMessage, 'type' | 'ref'>
  | { error: ErrorCode }
  | 'drop'
  | 'none'

/** What the fake server answers to a join. */
export type JoinAnswer =
  { cursor?: string; reset?: boolean } | { error: ErrorCode } | 'drop' | 'none'

export interface FakeServerOptions {
  version?: number
  user?: string
  /** Sends this version in the welcome, also when the client does not know it. */
  welcomeVersion?: number
  /** A token that the server refuses with `unauthorized`. */
  badToken?: string
  /** The answer to each write. The default is an ack with no document. */
  onWrite?: (op: StoreOp, room: string) => WriteAnswer
  /** The answer to each join. The default is an ack with no cursor. */
  onJoin?: (room: string, since: string | undefined) => JoinAnswer
  /** Sends no pong, as a server that is gone while the socket stays open. */
  ignorePing?: boolean
}

/** A fake server on a FakeHub: it answers hello, join, leave and write, and logs each message. */
export class FakeServer {
  readonly clock = new FakeClock()
  readonly network = new NetworkSwitch()
  readonly hub = new FakeHub({ clock: this.clock, network: this.network })
  readonly received: ClientMessage[] = []
  readonly peers: ServerTransport[] = []
  options: FakeServerOptions

  constructor(options: FakeServerOptions = {}) {
    this.options = options
    this.hub.onConnection(peer => {
      this.peers.push(peer)
      peer.onMessage(message => this.#answer(peer, message))
    })
  }

  /** The client messages of one type. */
  sent<T extends ClientMessage['type']>(type: T): Extract<ClientMessage, { type: T }>[] {
    return this.received.filter((m): m is Extract<ClientMessage, { type: T }> => m.type === type)
  }

  /** The newest open server end. */
  get peer(): ServerTransport {
    const peer = [...this.peers].reverse().find(p => p.isOpen)
    if (!peer) throw new Error('FakeServer: no open connection')
    return peer
  }

  push(message: ServerMessage): void {
    this.peer.send(message)
  }

  #answer(peer: ServerTransport, message: ClientMessage): void {
    this.received.push(message)
    const o = this.options
    switch (message.type) {
      case 'hello':
        if (o.badToken !== undefined && message.token === o.badToken) {
          peer.send({ type: 'error', code: 'unauthorized', message: 'token expired' })
          return
        }
        if (o.version !== undefined && !message.versions.includes(o.version)) {
          peer.send({ type: 'error', code: 'unsupported-version', message: 'no common version' })
          return
        }
        peer.send({
          type: 'welcome',
          version: o.welcomeVersion ?? o.version ?? 1,
          session: `s${this.peers.length}`,
          ...(o.user ? { user: { id: o.user } } : {}),
        })
        return
      case 'join': {
        const answer = o.onJoin?.(message.room, message.since) ?? {}
        if (answer === 'none') return
        if (answer === 'drop') {
          peer.close(1006, 'drop')
          return
        }
        if ('error' in answer) {
          peer.send({ type: 'error', ref: message.id, code: answer.error, message: answer.error })
          return
        }
        peer.send({
          type: 'ack',
          ref: message.id,
          ...(answer.cursor === undefined ? {} : { cursor: answer.cursor }),
          ...(answer.reset ? { reset: true } : {}),
        })
        return
      }
      case 'leave':
      case 'ping':
        if (message.type === 'ping' && o.ignorePing) return
        peer.send(
          message.type === 'ping'
            ? { type: 'pong', ref: message.id }
            : { type: 'ack', ref: message.id },
        )
        return
      case 'write': {
        const answer = o.onWrite?.(message.op, message.room) ?? { ack: true }
        if (answer === 'none') return
        if (answer === 'drop') {
          peer.close(1006, 'drop')
          return
        }
        if ('error' in answer) {
          peer.send({ type: 'error', ref: message.id, code: answer.error, message: answer.error })
          return
        }
        if ('ack' in answer) {
          peer.send({
            type: 'ack',
            ref: message.id,
            ...(answer.document ? { document: answer.document } : {}),
          })
        } else {
          peer.send({ type: 'reject', ref: message.id, ...answer })
        }
        return
      }
      default:
        return
    }
  }
}

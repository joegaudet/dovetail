import { encodeMessage, parseMessage } from '@dovetail-ts/protocol'
import type {
  ClientMessage,
  ClientTransport,
  CloseInfo,
  Message,
  ServerMessage,
  ServerTransport,
  Transport,
} from '@dovetail-ts/protocol'
import type { FakeClock } from './fake-clock'
import { NetworkSwitch } from './network-switch'

/** The timer methods that the hub uses: a FakeClock, or the global scope. */
type Timers = Pick<FakeClock, 'setTimeout'>

export interface FakeHubOptions {
  /** Schedules each delivery. Without it, deliveries use the real `setTimeout`. */
  clock?: Timers
  /** The network between the clients and the hub. Without it, the network is always online. */
  network?: NetworkSwitch
}

const DROPPED: CloseInfo = { code: 1006, reason: 'offline', wasClean: false }

/** One end of a connection. The other end is `peer`. */
class End<Out extends Message, In extends Message> implements Transport<Out, In> {
  peer: End<In, Out> | undefined
  #open = false
  #messages = new Set<(message: In) => void>()
  #closes = new Set<(info: CloseInfo) => void>()

  constructor(
    readonly link: Link,
    /** The side whose messages this end gets. */
    readonly from: 'client' | 'server',
  ) {}

  get isOpen(): boolean {
    return this.#open
  }

  open(): Promise<void> {
    return this.link.open()
  }

  /** Sends a message. It goes on the wire as text, so the other end gets a copy. */
  send(message: Out): void {
    if (!this.#open) throw new Error('FakeHub: the transport is not open')
    this.link.carry(this.peer, encodeMessage(message))
  }

  close(code = 1000, reason = ''): void {
    this.link.close({ code, reason, wasClean: true })
  }

  onMessage(listener: (message: In) => void): () => void {
    this.#messages.add(listener)
    return () => this.#messages.delete(listener)
  }

  onClose(listener: (info: CloseInfo) => void): () => void {
    this.#closes.add(listener)
    return () => this.#closes.delete(listener)
  }

  markOpen(): void {
    this.#open = true
  }

  /** Gets a frame from the wire. A frame that is not a valid message closes the connection. */
  receive(text: string): void {
    if (!this.#open) return
    const result = parseMessage(text, { from: this.from })
    if (!result.ok) {
      this.link.close({ code: 1007, reason: result.error.message, wasClean: false })
      return
    }
    // parseMessage checked the side of the message, so it is a message of type `In`.
    for (const listener of [...this.#messages]) listener(result.message as In)
  }

  closed(info: CloseInfo): void {
    if (!this.#open) return
    this.#open = false
    for (const listener of [...this.#closes]) listener(info)
  }
}

/** A connection between one client end and one server end. */
class Link {
  readonly client: End<ClientMessage, ServerMessage>
  readonly server: End<ServerMessage, ClientMessage>
  #state: 'new' | 'open' | 'closed' = 'new'

  constructor(readonly hub: FakeHub) {
    this.client = new End(this, 'server')
    this.server = new End(this, 'client')
    this.client.peer = this.server
    this.server.peer = this.client
  }

  async open(): Promise<void> {
    if (this.#state === 'open') return
    if (this.#state === 'closed') throw new Error('FakeHub: the transport is closed')
    if (!this.hub.network.isOnline) throw new Error('FakeHub: the network is offline')
    this.#state = 'open'
    this.client.markOpen()
    this.server.markOpen()
    this.hub.accept(this)
  }

  /** Delivers a frame to the end `to`, after the delay of the network. */
  carry(to: { receive(text: string): void } | undefined, text: string): void {
    const network = this.hub.network
    this.hub.timers.setTimeout(() => {
      if (this.#state !== 'open') return
      if (network.drops()) this.close(DROPPED)
      else to?.receive(text)
    }, network.delay())
  }

  close(info: CloseInfo): void {
    if (this.#state !== 'open') {
      this.#state = 'closed'
      return
    }
    this.#state = 'closed'
    this.hub.release(this)
    this.client.closed(info)
    this.server.closed(info)
  }
}

/**
 * An in-page server for tests and for the demo of the marketing page. Each `connect()` gives a
 * client transport. When it opens, the hub gives its server end to each `onConnection`
 * listener. Messages go as text through `parseMessage`, as on a real wire, and arrive after the
 * delay of the network switch.
 */
export class FakeHub {
  readonly network: NetworkSwitch
  readonly timers: Timers
  #links = new Set<Link>()
  #listeners = new Set<(peer: ServerTransport) => void>()

  constructor(options: FakeHubOptions = {}) {
    this.network = options.network ?? new NetworkSwitch()
    this.timers = options.clock ?? globalThis
    this.network.subscribe(() => {
      if (this.network.isOnline) return
      for (const link of [...this.#links]) link.close(DROPPED)
    })
  }

  /** The number of open connections. */
  get connections(): number {
    return this.#links.size
  }

  /** A new client transport. It connects on `open()`. */
  connect(): ClientTransport {
    return new Link(this).client
  }

  /** Calls `listener` with the server end of each new connection. Returns a function that stops it. */
  onConnection(listener: (peer: ServerTransport) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** @internal */
  accept(link: Link): void {
    this.#links.add(link)
    for (const listener of [...this.#listeners]) listener(link.server)
  }

  /** @internal */
  release(link: Link): void {
    this.#links.delete(link)
  }
}

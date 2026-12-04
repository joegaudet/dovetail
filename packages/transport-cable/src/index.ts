// The ActionCable transport (ADR 0012). It talks to the channel of the `dovetail-rails` gem.
// Each frame is the string field `frame` of the cable data, both ways, so the gem checks its
// size before it parses it. The transport does not reconnect: the Connection of
// @dovetail-ts/core makes a new transport for that.
import { createConsumer } from '@rails/actioncable'
import { encodeMessage, parseMessage } from '@dovetail-ts/protocol'
import type {
  ClientMessage,
  ClientTransport,
  CloseInfo,
  Limits,
  ServerMessage,
} from '@dovetail-ts/protocol'

/** The callbacks of one subscription, as ActionCable calls them. */
export interface CableMixin {
  connected?(): void
  disconnected?(): void
  rejected?(): void
  received?(data: unknown): void
}

export interface CableSubscription {
  send(data: object): boolean
  unsubscribe(): void
}

/** The parts of an ActionCable consumer (`createConsumer()`) that the transport uses. */
export interface CableConsumer {
  subscriptions: {
    create(params: Record<string, unknown>, mixin: CableMixin): CableSubscription
  }
  disconnect(): void
}

export interface CableTransportOptions {
  /** The cable URL, as `wss://example.com/cable`. The transport makes and owns a consumer. */
  url?: string
  /** A consumer of the app. The transport does not disconnect it. */
  consumer?: CableConsumer
  /** The channel class. Default `Dovetail::Channel`. */
  channel?: string
  /** More subscription params for the channel. */
  params?: Record<string, unknown>
  /** The limits for the frames of the server. */
  limits?: Partial<Limits>
}

export class CableTransport implements ClientTransport {
  readonly #options: CableTransportOptions
  #consumer: CableConsumer | undefined
  #subscription: CableSubscription | undefined
  #open = false
  /** The number of the last frame that went. The channel runs the frames in this order. */
  #seq = 0
  #messages = new Set<(message: ServerMessage) => void>()
  #closes = new Set<(info: CloseInfo) => void>()

  constructor(options: CableTransportOptions) {
    if (!options.url && !options.consumer) throw new Error('CableTransport: give url or consumer')
    this.#options = options
  }

  get isOpen(): boolean {
    return this.#open
  }

  /** Subscribes to the channel, and resolves on the confirmation. A transport opens once. */
  open(): Promise<void> {
    if (this.#consumer) return Promise.reject(new Error('CableTransport: open only once'))
    const consumer = this.#options.consumer ?? (createConsumer(this.#options.url) as CableConsumer)
    this.#consumer = consumer
    return new Promise((resolve, reject) => {
      this.#subscription = consumer.subscriptions.create(
        { channel: this.#options.channel ?? 'Dovetail::Channel', ...this.#options.params },
        {
          connected: () => {
            this.#open = true
            resolve()
          },
          rejected: () => {
            this.#release()
            reject(new Error('CableTransport: the channel rejected the subscription'))
          },
          disconnected: () => this.#closed({ code: 1006, reason: 'disconnected', wasClean: false }),
          received: data => this.#receive(data),
        },
      )
    })
  }

  send(message: ClientMessage): void {
    this.sendText(encodeMessage(message))
  }

  /** Sends one frame as it is. For tests and proxies: `send` is the normal way. */
  sendText(text: string): void {
    if (!this.#open || !this.#subscription) {
      throw new Error('CableTransport: the transport is not open')
    }
    // ActionCable runs the actions of a connection on a worker pool, in any order. The channel
    // runs the frames in the order of `seq` (R6).
    this.#subscription.send({ frame: text, seq: ++this.#seq })
  }

  close(code = 1000, reason = ''): void {
    this.#closed({ code, reason, wasClean: true })
  }

  onMessage(listener: (message: ServerMessage) => void): () => void {
    this.#messages.add(listener)
    return () => this.#messages.delete(listener)
  }

  onClose(listener: (info: CloseInfo) => void): () => void {
    this.#closes.add(listener)
    return () => this.#closes.delete(listener)
  }

  #receive(data: unknown): void {
    if (!this.#open) return
    const frame = typeof data === 'object' && data !== null && 'frame' in data ? data.frame : ''
    const result = parseMessage(typeof frame === 'string' ? frame : '', {
      from: 'server',
      limits: this.#options.limits,
    })
    if (!result.ok) {
      return this.#closed({ code: 1007, reason: result.error.message, wasClean: false })
    }
    for (const listener of [...this.#messages]) listener(result.message)
  }

  /** Stops the subscription, and the consumer when the transport made it. */
  #release(): void {
    this.#subscription?.unsubscribe()
    if (!this.#options.consumer) this.#consumer?.disconnect()
  }

  #closed(info: CloseInfo): void {
    if (!this.#open) return
    this.#open = false
    this.#release()
    for (const listener of [...this.#closes]) listener(info)
  }
}

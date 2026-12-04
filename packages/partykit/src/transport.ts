// A Dovetail `Transport` over PartySocket. It does not reconnect: the `Connection` of
// `@dovetail-ts/core` makes a new transport for each attempt (ADR 0011).
import { PartySocket } from 'partysocket'
import type { PartySocketOptions } from 'partysocket'
import { encodeMessage, parseMessage } from '@dovetail-ts/protocol'
import type {
  ClientMessage,
  ClientTransport,
  CloseInfo,
  Limits,
  ServerMessage,
} from '@dovetail-ts/protocol'

export type PartySocketTransportOptions = Omit<
  PartySocketOptions,
  'maxRetries' | 'shouldReconnectOnClose' | 'startClosed'
> & {
  /** The limits for the frames of the party. */
  limits?: Partial<Limits>
}

export class PartySocketTransport implements ClientTransport {
  readonly #options: PartySocketTransportOptions
  #socket: PartySocket | undefined
  #open = false
  /** Rejects the `open()` in progress, or undefined. */
  #opening: ((error: Error) => void) | undefined
  #messages = new Set<(message: ServerMessage) => void>()
  #closes = new Set<(info: CloseInfo) => void>()

  constructor(options: PartySocketTransportOptions) {
    this.#options = options
  }

  get isOpen(): boolean {
    return this.#open
  }

  /** Opens the socket. A transport opens once. */
  open(): Promise<void> {
    if (this.#socket) return Promise.reject(new Error('PartySocketTransport: open only once'))
    const { limits: _limits, ...options } = this.#options
    // One attempt only. `maxRetries` counts the first attempt too.
    const socket = new PartySocket({
      ...options,
      maxRetries: 1,
      shouldReconnectOnClose: () => false,
    })
    this.#socket = socket
    return new Promise((resolve, reject) => {
      this.#opening = reject
      socket.addEventListener('open', () => {
        // After a close() in the open, the socket is closed: it does not open the transport.
        if (this.#opening !== reject) return
        this.#opening = undefined
        this.#open = true
        resolve()
      })
      socket.addEventListener('error', () => {
        if (this.#opening !== reject) return
        this.#opening = undefined
        reject(new Error('PartySocketTransport: could not open the socket'))
      })
      socket.addEventListener('message', event => this.#receive(event.data))
      socket.addEventListener('close', event =>
        this.#closed({ code: event.code, reason: event.reason, wasClean: event.wasClean }),
      )
    })
  }

  send(message: ClientMessage): void {
    if (!this.#open || !this.#socket)
      throw new Error('PartySocketTransport: the socket is not open')
    this.#socket.send(encodeMessage(message))
  }

  close(code = 1000, reason = ''): void {
    const opening = this.#opening
    if (opening) {
      // The socket is still opening. Stop it, so that no socket stays open with no user.
      this.#opening = undefined
      this.#socket?.close()
      opening(new Error('PartySocketTransport: closed while it opened'))
      return
    }
    if (!this.#open) return
    // PartySocket sends its close event at once, so the listeners get the protocol code first.
    this.#closed({ code, reason, wasClean: true })
    // A browser socket takes only 1000 and 3000-4999, so a protocol code as 1007 goes as 4007.
    this.#socket?.close(code === 1000 || code >= 3000 ? code : 4000 + (code % 1000), reason)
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
    const result = parseMessage(typeof data === 'string' ? data : '', {
      from: 'server',
      limits: this.#options.limits,
    })
    if (!result.ok) return this.close(1007, result.error.message.slice(0, 120))
    for (const listener of [...this.#messages]) listener(result.message)
  }

  #closed(info: CloseInfo): void {
    if (!this.#open) return
    this.#open = false
    for (const listener of [...this.#closes]) listener(info)
  }
}

// The WebSocket transport (ADR 0001). It moves protocol frames and does not change them. It
// does not reconnect: the Connection of @dovetail-ts/core makes a new transport for that.
import { encodeMessage, parseMessage } from '@dovetail-ts/protocol'
import type {
  ClientMessage,
  ClientTransport,
  CloseInfo,
  Limits,
  ServerMessage,
} from '@dovetail-ts/protocol'

export interface WebSocketTransportOptions {
  /** The WebSocket endpoint, as `wss://example.com/dovetail/ws`. */
  url: string | URL
  protocols?: string | string[]
  /** The WebSocket class. Default: the global `WebSocket` (browsers and Node 22+). */
  WebSocket?: typeof WebSocket
  /** The limits for the frames of the server. */
  limits?: Partial<Limits>
}

export class WebSocketTransport implements ClientTransport {
  readonly #options: WebSocketTransportOptions
  #socket: WebSocket | undefined
  #open = false
  /** Rejects the `open()` in progress, or undefined. */
  #opening: ((error: Error) => void) | undefined
  #messages = new Set<(message: ServerMessage) => void>()
  #closes = new Set<(info: CloseInfo) => void>()

  constructor(options: WebSocketTransportOptions) {
    this.#options = options
  }

  get isOpen(): boolean {
    return this.#open
  }

  /** Opens the socket. A transport opens once. */
  open(): Promise<void> {
    if (this.#socket) return Promise.reject(new Error('WebSocketTransport: open only once'))
    const Socket = this.#options.WebSocket ?? globalThis.WebSocket
    const socket = new Socket(this.#options.url, this.#options.protocols)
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
        reject(new Error('WebSocketTransport: could not open the socket'))
      })
      socket.addEventListener('message', event => this.#receive(event.data))
      socket.addEventListener('close', event =>
        this.#closed({ code: event.code, reason: event.reason, wasClean: event.wasClean }),
      )
    })
  }

  send(message: ClientMessage): void {
    this.sendText(encodeMessage(message))
  }

  /** Sends one frame as it is. For tests and proxies: `send` is the normal way. */
  sendText(text: string): void {
    if (!this.#open || !this.#socket) throw new Error('WebSocketTransport: the socket is not open')
    this.#socket.send(text)
  }

  close(code = 1000, reason = ''): void {
    const opening = this.#opening
    if (opening) {
      // The socket is still opening. Stop it, so that no socket stays open with no user.
      this.#opening = undefined
      this.#socket?.close()
      opening(new Error('WebSocketTransport: closed while it opened'))
      return
    }
    if (!this.#open) return
    // A browser socket takes only 1000 and 3000-4999, so a protocol code as 1007 goes as 4007.
    this.#socket?.close(code === 1000 || code >= 3000 ? code : 4000 + (code % 1000), reason)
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

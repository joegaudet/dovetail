// The server end of one connection over a text wire (a WebSocket or SSE with POST). It is the
// trust boundary: each frame goes through parseMessage. A frame that is not valid gets an
// `error` message of the same code (docs/protocol.md), and the connection stays open.
import { encodeMessage, parseMessage } from '@dovetail-ts/protocol'
import type {
  ClientMessage,
  CloseInfo,
  Limits,
  ServerMessage,
  ServerTransport,
} from '@dovetail-ts/protocol'

/** The wire under a TextSocket. */
export interface TextSink {
  send(text: string): void
  close(code: number, reason: string): void
  /** The bytes that wait to go. Without it, the socket does not check the backpressure. */
  buffered?(): number
}

export interface TextSocketLimits extends Limits {
  /** The bytes that can wait in the sink. Over it, the socket closes with 1013. */
  maxBufferedBytes: number
}

/** The longest text of an `error` message. A path comes from the client, so it has a limit. */
const MAX_ERROR_TEXT = 200

export class TextSocket implements ServerTransport {
  #open = true
  #messages = new Set<(message: ClientMessage) => void>()
  #closes = new Set<(info: CloseInfo) => void>()

  constructor(
    readonly sink: TextSink,
    readonly limits: Partial<TextSocketLimits> = {},
  ) {}

  get isOpen(): boolean {
    return this.#open
  }

  async open(): Promise<void> {}

  send(message: ServerMessage): void {
    if (!this.#open) throw new Error('TextSocket: the connection is closed')
    this.sink.send(encodeMessage(message))
    // A client that does not read must not fill the memory of the server.
    const max = this.limits.maxBufferedBytes
    if (max !== undefined && (this.sink.buffered?.() ?? 0) > max) this.close(1013, 'too slow')
  }

  close(code = 1000, reason = ''): void {
    if (!this.#open) return
    this.sink.close(code, reason)
    this.closed({ code, reason, wasClean: true })
  }

  onMessage(listener: (message: ClientMessage) => void): () => void {
    this.#messages.add(listener)
    return () => this.#messages.delete(listener)
  }

  onClose(listener: (info: CloseInfo) => void): () => void {
    this.#closes.add(listener)
    return () => this.#closes.delete(listener)
  }

  /** Gives one frame from the wire. */
  receive(text: string): void {
    if (!this.#open) return
    const result = parseMessage(text, { from: 'client', limits: this.limits })
    if (!result.ok) {
      const { code, message } = result.error
      this.send({ type: 'error', code, message: message.slice(0, MAX_ERROR_TEXT) })
      return
    }
    for (const listener of [...this.#messages]) listener(result.message)
  }

  /** Tells the socket that the wire closed. */
  closed(info: CloseInfo): void {
    if (!this.#open) return
    this.#open = false
    for (const listener of [...this.#closes]) listener(info)
  }
}

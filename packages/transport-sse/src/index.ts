// The SSE transport (ADR 0012). The server frames arrive on one event stream. Each client
// frame goes in its own POST, one at a time, so the server gets them in order. The transport
// does not reconnect: the Connection of @dovetail-ts/core makes a new transport for that.
import { parseSse, readText } from '@ember-marquetry/sse'
import type { SseEvent } from '@ember-marquetry/sse'
import { encodeMessage, parseMessage } from '@dovetail-ts/protocol'
import type {
  ClientMessage,
  ClientTransport,
  CloseInfo,
  Limits,
  ServerMessage,
} from '@dovetail-ts/protocol'

export interface SseTransportOptions {
  /**
   * The SSE endpoint, as `https://example.com/dovetail/sse`. The POSTs go to the same URL, with
   * the connection id in the `Dovetail-Connection` header. Give the `Authorization` header in
   * `headers`: the server needs the same one on the stream and on each POST.
   */
  url: string
  /** Default: the global `fetch`. */
  fetch?: (input: string, init?: RequestInit) => Promise<Response>
  /** More headers for each request. */
  headers?: Record<string, string>
  /** The limits for the frames of the server. */
  limits?: Partial<Limits>
}

export class SseTransport implements ClientTransport {
  readonly #options: SseTransportOptions
  readonly #abort = new AbortController()
  #started = false
  #open = false
  #connection = ''
  #posts: Promise<unknown> = Promise.resolve()
  #messages = new Set<(message: ServerMessage) => void>()
  #closes = new Set<(info: CloseInfo) => void>()

  constructor(options: SseTransportOptions) {
    this.#options = options
  }

  get isOpen(): boolean {
    return this.#open
  }

  #fetch(input: string, init: RequestInit): Promise<Response> {
    return (this.#options.fetch ?? globalThis.fetch)(input, {
      ...init,
      headers: { ...this.#options.headers, ...(init.headers as Record<string, string>) },
      signal: this.#abort.signal,
    })
  }

  /** Opens the stream, and resolves on its `open` event. A transport opens once. */
  async open(): Promise<void> {
    if (this.#started) throw new Error('SseTransport: open only once')
    this.#started = true
    const response = await this.#fetch(this.#options.url, {
      headers: { accept: 'text/event-stream' },
    })
    if (!response.ok || !response.body) {
      this.#abort.abort()
      throw new Error(`SseTransport: the endpoint answered ${response.status}`)
    }
    const events = parseSse(readText(response.body))
    const first = await events.next()
    const connection = first.done ? undefined : connectionOf(first.value)
    if (!connection) {
      this.#abort.abort()
      throw new Error('SseTransport: the stream did not start with an open event')
    }
    this.#connection = connection
    this.#open = true
    void this.#pump(events)
  }

  send(message: ClientMessage): void {
    this.sendText(encodeMessage(message))
  }

  /** Sends one frame as it is. For tests and proxies: `send` is the normal way. */
  sendText(text: string): void {
    if (!this.#open) throw new Error('SseTransport: the transport is not open')
    this.#posts = this.#posts.then(async () => {
      if (!this.#open) return
      try {
        const response = await this.#fetch(this.#options.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'dovetail-connection': this.#connection },
          body: text,
        })
        if (!response.ok) this.#closed({ code: 1011, reason: 'a POST failed', wasClean: false })
      } catch {
        this.#closed({ code: 1006, reason: 'a POST failed', wasClean: false })
      }
    })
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

  async #pump(events: AsyncGenerator<SseEvent>): Promise<void> {
    try {
      for await (const event of events) {
        if (!this.#open) return
        if (event.event !== 'message') continue
        const result = parseMessage(event.data, { from: 'server', limits: this.#options.limits })
        if (!result.ok) {
          return this.#closed({ code: 1007, reason: result.error.message, wasClean: false })
        }
        for (const listener of [...this.#messages]) listener(result.message)
      }
    } catch {
      // The stream broke. The close below reports it.
    }
    this.#closed({ code: 1006, reason: 'the stream closed', wasClean: false })
  }

  #closed(info: CloseInfo): void {
    if (!this.#open) return
    this.#open = false
    this.#abort.abort()
    for (const listener of [...this.#closes]) listener(info)
  }
}

function connectionOf(event: SseEvent): string | undefined {
  if (event.event !== 'open') return undefined
  try {
    const { connection } = JSON.parse(event.data) as { connection?: unknown }
    return typeof connection === 'string' && connection.length > 0 ? connection : undefined
  } catch {
    return undefined
  }
}

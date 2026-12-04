// A transport moves protocol messages between a client and a server and does not change them
// (ADR 0001). Each transport (WebSocket, SSE, ActionCable, the fake transport of the tests)
// implements this interface. A transport calls parseMessage on each message that arrives.
import type { ClientMessage, ServerMessage } from './messages'

/** Why a connection closed. The codes are the WebSocket close codes. */
export interface CloseInfo {
  code: number
  reason: string
  /** False when the network or the server dropped the connection. */
  wasClean: boolean
}

/** A connection that sends messages of type `Out` and receives messages of type `In`. */
export interface Transport<Out = ClientMessage, In = ServerMessage> {
  /** Opens the connection. Resolves when the transport can send. Rejects when it cannot open. */
  open(): Promise<void>
  /** Sends one message. Throws when the transport is not open. */
  send(message: Out): void
  /** Closes the connection. */
  close(code?: number, reason?: string): void
  /** True from the end of `open()` to the close. */
  readonly isOpen: boolean
  /** Calls `listener` for each valid message that arrives. Returns a function that stops it. */
  onMessage(listener: (message: In) => void): () => void
  /** Calls `listener` when the connection closes. Returns a function that stops it. */
  onClose(listener: (info: CloseInfo) => void): () => void
}

/** The client end of a connection. */
export type ClientTransport = Transport<ClientMessage, ServerMessage>

/** The server end of one client connection. */
export type ServerTransport = Transport<ServerMessage, ClientMessage>

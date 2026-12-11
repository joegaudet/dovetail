// The messages of the Dovetail wire protocol, version 1. docs/protocol.md is the spec.
import type { TraceContext } from './trace'

/** A value that JSON can carry. */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }

/** A JSON object. */
export type JsonObject = { [key: string]: JsonValue }

/** The type and the id of one JSON:API resource. */
export interface ResourceIdentifier {
  type: string
  id: string
}

/** A JSON:API relationship. Dovetail reads only `data`. */
export interface Relationship {
  data: ResourceIdentifier | ResourceIdentifier[] | null
  links?: JsonObject
  meta?: JsonObject
}

/** A JSON:API resource object. */
export interface Resource {
  type: string
  id: string
  attributes?: JsonObject
  relationships?: { [name: string]: Relationship }
  links?: JsonObject
  meta?: JsonObject
}

/** A JSON:API document with primary data, as `store.push` takes it. */
export interface JsonApiDocument {
  data: Resource | Resource[] | null
  included?: Resource[]
  meta?: JsonObject
}

/** A JSON:API error object. */
export interface JsonApiError {
  id?: string
  status?: string
  code?: string
  title?: string
  detail?: string
  source?: { pointer?: string; parameter?: string; header?: string }
  meta?: JsonObject
}

/** One change to the store: put a document in it, or remove one record. */
export type StoreOp =
  { op: 'upsert'; document: JsonApiDocument } | { op: 'delete'; ref: ResourceIdentifier }

/** The codes of an `error` message. A new code needs a new protocol version. */
export const ERROR_CODES = [
  'invalid-message',
  'too-large',
  'unsupported-version',
  'unauthorized',
  'forbidden',
  'not-joined',
  'rate-limited',
  'internal',
] as const

export type ErrorCode = (typeof ERROR_CODES)[number]

// Client to server.

/** The first message of a connection. It names the protocol versions that the client knows. */
export interface HelloMessage extends TraceContext {
  type: 'hello'
  versions: number[]
  /** The token from the host `getToken()` hook (ADR 0007). */
  token?: string
  client?: { name: string; version: string }
}

/** Joins a room. `since` is the last feed cursor that the client has, to get the changes after it. */
export interface JoinMessage extends TraceContext {
  type: 'join'
  id: string
  room: string
  since?: string
}

/** Leaves a room. */
export interface LeaveMessage extends TraceContext {
  type: 'leave'
  id: string
  room: string
}

/** A store write from the optimistic ledger. The server answers `ack` or `reject`. */
export interface WriteMessage extends TraceContext {
  type: 'write'
  id: string
  room: string
  op: StoreOp
}

/** Asks the server for a `pong`. */
export interface PingMessage {
  type: 'ping'
  id: string
}

// Both directions. The server relays these to the other members of the room.

/** A CRDT update of one document in a room, as base64. */
export interface DocUpdateMessage {
  type: 'doc-update'
  room: string
  doc: string
  update: string
  /** The session that made the update. The server sets it when it relays the update. */
  origin?: string
}

/**
 * The sync handshake of one document. Step 1 sends a state vector. Step 2 answers with the
 * update that the other side does not have.
 */
export type DocSyncMessage =
  | { type: 'doc-sync'; room: string; doc: string; step: 1; stateVector: string }
  | { type: 'doc-sync'; room: string; doc: string; step: 2; update: string }

/** The awareness state of one client in a room: user, status, cursor, typing. Null removes it. */
export interface AwarenessMessage {
  type: 'awareness'
  room: string
  /** The session of the client. The server sets it when it relays the state. */
  clientId?: string
  state: JsonObject | null
}

// Server to client.

/** The answer to `hello`: the version that both sides use, and the session id. */
export interface WelcomeMessage {
  type: 'welcome'
  version: number
  session: string
  user?: { id: string }
}

/** The request `ref` is done. A write ack can carry the server state of the record. */
export interface AckMessage {
  type: 'ack'
  ref: string
  cursor?: string
  /**
   * On the ack of a join with `since`: the server cannot send the changes after `since` (its
   * history is shorter, or it restarted). It sends no feed, and `cursor` is the current cursor.
   * The client must load the data of the room again. A client that does not know it ignores it.
   */
  reset?: boolean
  document?: JsonApiDocument
}

/** The server refused the write `ref`. The client rolls it back (ADR 0004). */
export interface RejectMessage {
  type: 'reject'
  ref: string
  /** An HTTP 4xx status. A 4xx write goes to the dead-letter list (ADR 0005). */
  status: number
  errors: JsonApiError[]
}

/** A protocol error. With `ref`, it is the answer to that request. */
export interface ErrorMessage {
  type: 'error'
  ref?: string
  code: ErrorCode
  message: string
}

/** Store changes for a room, in server order. `cursor` marks the position after them. */
export interface FeedMessage extends TraceContext {
  type: 'feed'
  room: string
  cursor: string
  ops: StoreOp[]
}

/** The answer to `ping`. */
export interface PongMessage {
  type: 'pong'
  ref: string
}

export type ClientMessage =
  | HelloMessage
  | JoinMessage
  | LeaveMessage
  | WriteMessage
  | PingMessage
  | DocUpdateMessage
  | DocSyncMessage
  | AwarenessMessage

export type ServerMessage =
  | WelcomeMessage
  | AckMessage
  | RejectMessage
  | ErrorMessage
  | FeedMessage
  | PongMessage
  | DocUpdateMessage
  | DocSyncMessage
  | AwarenessMessage

export type Message = ClientMessage | ServerMessage

/** The types that a client sends. */
export const CLIENT_TYPES = [
  'hello',
  'join',
  'leave',
  'write',
  'ping',
  'doc-update',
  'doc-sync',
  'awareness',
] as const

/** The types that a server sends. */
export const SERVER_TYPES = [
  'welcome',
  'ack',
  'reject',
  'error',
  'feed',
  'pong',
  'doc-update',
  'doc-sync',
  'awareness',
] as const

/** The text form of a message on the wire. */
export function encodeMessage(message: Message): string {
  return JSON.stringify(message)
}

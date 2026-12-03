// The conformance cases (ADR 0001). Each Dovetail server must pass each case: the Node server
// and the Rails gem (M5). A protocol change needs a new case. The list grows with each
// milestone.
import type { ClientMessage, ServerMessage } from '@dovetail-ts/protocol'

/** The clients of a case. One connection each. */
export type ClientName = 'a' | 'b'

/** One step of a case, on the connection of `client` (`a` by default). */
export type Step =
  /** Sends a message. */
  | { client?: ClientName; send: ClientMessage }
  /** Sends text that is not a valid message. */
  | { client?: ClientName; sendRaw: string }
  /**
   * Waits for the next message on the connection. It must have the fields of `expect`, and can
   * have more (a server chooses the session id, for example).
   */
  | { client?: ClientName; expect: Partial<ServerMessage> & { type: ServerMessage['type'] } }

export interface ConformanceCase {
  id: string
  title: string
  steps: Step[]
}

const hello = (client: ClientName = 'a'): Step[] => [
  { client, send: { type: 'hello', versions: [1] } },
  { client, expect: { type: 'welcome', version: 1 } },
]

const joined = (client: ClientName, id: string): Step[] => [
  ...hello(client),
  { client, send: { type: 'join', id, room: 'conformance:1' } },
  { client, expect: { type: 'ack', ref: id } },
]

/** The cases, as a new list on each call. */
export function conformanceCases(): ConformanceCase[] {
  return [
    {
      id: 'hello-welcome',
      title: 'The server answers hello with welcome and the common version',
      steps: hello(),
    },
    {
      id: 'hello-unsupported-version',
      title: 'The server refuses a hello with no common version',
      steps: [
        { send: { type: 'hello', versions: [99] } },
        { expect: { type: 'error', code: 'unsupported-version' } },
      ],
    },
    {
      id: 'invalid-message',
      title: 'The server answers a message that is not valid with an invalid-message error',
      steps: [
        ...hello(),
        { sendRaw: '{"type":"join","id":"r1"}' },
        { expect: { type: 'error', code: 'invalid-message' } },
      ],
    },
    {
      id: 'join-ack',
      title: 'The server acks a join',
      steps: joined('a', 'r1'),
    },
    {
      id: 'leave-ack',
      title: 'The server acks a leave',
      steps: [
        ...joined('a', 'r1'),
        { send: { type: 'leave', id: 'r2', room: 'conformance:1' } },
        { expect: { type: 'ack', ref: 'r2' } },
      ],
    },
    {
      id: 'ping-pong',
      title: 'The server answers ping with pong',
      steps: [
        ...hello(),
        { send: { type: 'ping', id: 'p1' } },
        { expect: { type: 'pong', ref: 'p1' } },
      ],
    },
    {
      id: 'write-not-joined',
      title: 'The server refuses a write to a room that the client did not join',
      steps: [
        ...hello(),
        {
          send: {
            type: 'write',
            id: 'w1',
            room: 'conformance:2',
            op: { op: 'delete', ref: { type: 'note', id: '1' } },
          },
        },
        { expect: { type: 'error', ref: 'w1', code: 'not-joined' } },
      ],
    },
    {
      id: 'awareness-relay',
      title: 'The server relays awareness to the other members of the room, with the client id',
      steps: [
        ...joined('a', 'r1'),
        ...joined('b', 'r1'),
        {
          client: 'a',
          send: { type: 'awareness', room: 'conformance:1', state: { typing: true } },
        },
        {
          client: 'b',
          expect: { type: 'awareness', room: 'conformance:1', state: { typing: true } },
        },
      ],
    },
    {
      id: 'doc-update-relay',
      title: 'The server relays a doc update to the other members of the room',
      steps: [
        ...joined('a', 'r1'),
        ...joined('b', 'r1'),
        {
          client: 'a',
          send: { type: 'doc-update', room: 'conformance:1', doc: 'body', update: 'AAEC' },
        },
        {
          client: 'b',
          expect: { type: 'doc-update', room: 'conformance:1', doc: 'body', update: 'AAEC' },
        },
      ],
    },
  ]
}

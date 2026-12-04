# Connection and life cycle

`Connection` of `@dovetail-ts/core` connects the client to a Dovetail server over a transport.
The `dovetail` service of the Ember add-on makes one for you. Use the class directly in code
without Ember.

## Make a connection

```ts
import { Connection } from '@dovetail-ts/core'
import { WebSocketTransport } from '@dovetail-ts/transport-ws'

const connection = new Connection({
  transport: () => new WebSocketTransport({ url: 'wss://example.com/dovetail/ws' }),
  getToken: () => session.token,
})
connection.connect()
```

`transport` is a factory, not one transport. A transport opens one time only, so the connection
makes a new transport for each attempt.

## The states

The life cycle is a Switchyard statechart (`ConnectionMachine`). `connection.state.value` is one
of these states:

| State          | What it means                                                           |
| -------------- | ----------------------------------------------------------------------- |
| `idle`         | The connection did not start. Call `connect()`.                         |
| `connecting`   | The transport opens, and the client sends `hello`.                      |
| `open`         | The server answered `welcome`. Requests can go.                         |
| `reconnecting` | The transport closed. The next attempt starts after a backoff.          |
| `offline`      | The device is offline. The connection waits until it is online again.   |
| `closed`       | `close()` stopped it, or the server does not know the protocol version. |

The Ember service shows a simpler `status`: `online`, `connecting`, `reconnecting` or `offline`.
`<Dovetail::ConnectionBadge>` shows it.

## The options

| Option              | Default                      | What it does                                                                    |
| ------------------- | ---------------------------- | ------------------------------------------------------------------------------- |
| `transport`         | (required)                   | Makes a new transport for each attempt.                                         |
| `getToken`          | none                         | The auth hook. The connection calls it before each attempt. See below.          |
| `network`           | `browserNetwork()`           | The online state of the device.                                                 |
| `clock`             | `globalThis`                 | The timers of the backoff, the ack timeout and the heartbeat.                   |
| `backoff`           | `{ base: 500, max: 30_000 }` | The steps of the reconnect delay. Each delay is between half and all of a step. |
| `ackTimeout`        | `15_000`                     | The time to wait for the answer to a request.                                   |
| `heartbeatInterval` | `30_000`                     | The time between two pings. 0 sends no ping.                                    |
| `joinUserRoom`      | `false`                      | Joins the per-user room of the user, for notifications.                         |
| `client`            | none                         | The name and the version of the client, for the `hello`.                        |

`getToken` is necessary when the server has an `authenticate` hook. Such a server refuses a
missing or blank token with `unauthorized`, unless the host sets `allowAnonymous` on the server.

## Reconnect and backoff

- The delay doubles from `base` (500 ms) to `max` (30 s). The jitter gives a delay between half
  the step and the full step. The offline queue uses the same function (`backoffDelay`).
- After each open, the connection joins each room again with the last feed cursor, so the server
  sends only the changes after that cursor. When the server cannot do that, its `ack` has
  `reset: true`: read [The store feed](store-feed.md).
- The connection sends a `ping` each `heartbeatInterval`. A ping with no `pong` in `ackTimeout`
  moves the connection to `reconnecting`.
- An `unauthorized` error means that the token expired. The connection closes, and the next
  attempt gets a new token from `getToken`.
- `unsupported-version` is fatal. The state goes to `closed`, with no retry.

## The members

- `state`, `isOpen`, `isOnline`, `attempt`, `session`, `version`, `user` and `error`.
- `connect()` and `close()`.
- `onStateChange(listener)`, `onMessage(type, listener)`, `onFeed(room, listener)`,
  `onJoin(room, listener)` and `onReset(room, listener)`. Each one gives a function that stops
  it. `onJoin` runs after each join ack, also after a reconnect.
- `onReset` runs after a join ack with `reset: true`, before the `onJoin` listeners. The server
  could not send each change after the cursor, so load the data of the room again. The sync
  client does this with its `reload` option: read [The store feed](store-feed.md).
- `retain(room)` joins a room and gives a release function. The connection leaves the room when
  the last holder releases it. Use it, not `join` and `leave`, when more than one part of an app
  uses a room.
- `holders(room)` gives the number of holders of a room: the `retain` calls that are not
  released. `onHoldersChange(listener)` runs with the room after each change, because a second
  hold sends no message. The [Inspector](../testing/inspector.md) shows the count of each room.
- `join(room, since?)` and `leave(room)`.
- `write(id, room, op)` gives `{ status: 'ack' }` or `{ status: 'reject' }`.
- `ping()` resolves at the `pong`. The server handles the messages of one connection in order, so
  at the `pong` it has each message that was sent before the ping.
- `send(message)` sends one message. It throws a `NetworkError` when the connection is not open.

## Errors

A request fails with a `NetworkError` when the connection is not open, when it closes before the
answer, or when no answer comes in `ackTimeout`. A caller can try it again. A `ProtocolError` is an
error that a retry cannot fix.

## The network signal

`network` tells the connection if the device is online. `browserNetwork()` reads
`navigator.onLine` and the `online` and `offline` events. `ALWAYS_ONLINE` is always online. In
tests, give the `network` of `inPageServer()` or a `NetworkSwitch`: read
[Test support](../testing/test-support.md).

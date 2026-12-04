# Node server

`@dovetail-ts/server` is the Node server of Dovetail: rooms, relay, presence, the store feed,
notifications and the auth hooks. It is on Hono and `ws`. It passes the conformance suite over
WebSocket and SSE.

## Start a server

```ts
import { createDovetailServer, listen } from '@dovetail-ts/server'

const server = createDovetailServer({
  authenticate, // Read Auth hooks: null for a blank token, and a digest in constant time.
  authorize: async (user, room, action) => (await canAccess(user, room, action)) === true,
  handleWrite: async ({ user, room, op }) => {
    const document = await save(user, op)
    return document
      ? { ok: true, document }
      : { ok: false, status: 422, errors: [{ title: 'Invalid' }] }
  },
})
const { url, close } = await listen(server, { port: 3000, path: '/dovetail' })
```

`listen(server, { port, hostname, path })` serves the routes on Node with `ws`, and gives
`{ port, url, close() }`. The `authenticate` function is on the
[Auth hooks](../features/auth-hooks.md) page. Read [Security](security.md) before you go to
production.

## The hooks

`createDovetailServer(options)` gives a `DovetailServer`. Its options are the hooks and the
stores:

| Option               | Default             | What it does                                                                                                                                                               |
| -------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `authenticate`       | none (user null)    | `(token) => user \| null`. Null refuses the `hello`.                                                                                                                       |
| `allowAnonymous`     | false               | Gives a missing or blank token to `authenticate` as `undefined`. Without it, the server refuses such a token before the hook.                                              |
| `authorize`          | allow               | `(user, room, action) => boolean`. Only `true` allows. Called for each join, and with `write` for each write, doc update and doc sync step 2.                              |
| `authorizeAwareness` | set `state.user.id` | `(user, room, state) => state \| false`. Gives the state to relay, or false to refuse it (`forbidden`). Without it, the server sets `state.user.id` to the id of the user. |
| `onWarning`          | `console.warn`      | Gets each warning, as the one for `authenticate` with no `authorize`.                                                                                                      |
| `handleWrite`        | ack, feed the op    | `({ user, session, id, room, op }) => WriteResult`. `id` is the write id, so a host can skip a resend.                                                                     |
| `docs`               | memory              | A `DocPersistence`: the doc updates of each document, as base64.                                                                                                           |
| `mergeUpdates`       | none                | Merges doc updates (as `Y.mergeUpdates`), so a sync sends one step 2. When it throws, the sync sends each update.                                                          |
| `validateUpdate`     | none                | `(update, { user, session, room, doc }) => boolean`. False refuses a doc update with `invalid-message`.                                                                    |
| `notifications`      | memory              | A `NotificationStore`.                                                                                                                                                     |
| `limits`             | protocol defaults   | The limits of `parseMessage` and of the server. Read [Limits](#limits).                                                                                                    |
| `awarenessTimeout`   | 30000 ms            | The time after which an awareness state with no update goes.                                                                                                               |
| `clock`              | the system clock    | `now`, `setTimeout`, `clearTimeout`. A `FakeClock` fits.                                                                                                                   |
| `onError`            | none                | Gets each exception of a hook. The client gets a safe `internal` error.                                                                                                    |
| `onSessionEnd`       | none                | `(session) => void`, once when a connection closes. Read below.                                                                                                            |

### Limits

`limits` takes these fields. Each one has a safe default.

| Limit                  | Default | What it limits                                                                                                  |
| ---------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| `maxMessageBytes`      | 1 MiB   | The size of a frame (`parseMessage`).                                                                           |
| `maxNameLength`        | 256     | A room, a doc name, an id or a cursor (`parseMessage`).                                                         |
| `maxOps`               | 1000    | The ops of one feed message (`parseMessage`).                                                                   |
| `maxDepth`             | 32      | The nesting of JSON (`parseMessage`).                                                                           |
| `maxRooms`             | 100     | The rooms that one connection can join.                                                                         |
| `feedHistory`          | 1000    | The feed ops that each room keeps for a join with `since`.                                                      |
| `feedHistoryBytes`     | 1 MiB   | The size (JSON) of the feed ops that each room keeps.                                                           |
| `roomIdleMs`           | 600000  | The time after which the server forgets a room with no members, and its feed history.                           |
| `maxConnections`       | 10000   | The open connections. A new WebSocket closes with 1013; a new SSE stream gets 503.                              |
| `maxQueue`             | 1000    | The frames of one connection that wait. Over it, a frame gets `rate-limited`.                                   |
| `maxMessagesPerSecond` | 200     | The frames per second of one connection. Over it, a frame gets `rate-limited`.                                  |
| `helloTimeoutMs`       | 10000   | The time for the `hello` of a new connection. Then it closes with 1008.                                         |
| `pingMs`               | 30000   | The time between two WebSocket pings. A socket with no pong in that time ends.                                  |
| `maxBufferedBytes`     | 4 MiB   | The bytes that wait to go to a client (WebSocket buffer, SSE stream). Over it, the connection closes with 1013. |

`dovetailRoutes` checks the size of each WebSocket frame, also when you mount it with your own
`ws` server: a frame over `maxMessageBytes` closes the socket with 1009. Give your `ws` server
`maxPayload: maxMessageBytes` too, so that it does not read a large frame into memory.

When the history of a room does not have each op after the `since` of a join (the cursor is
older, the room was forgotten, or the server restarted), the `ack` has `reset: true` and no feed
follows. The client must load the room again: read
[The store feed](../features/store-feed.md). The first cursor of a room comes from the clock, so
a cursor of an earlier process never matches a new op.

The memory stores (`MemoryDocPersistence`, `MemoryNotificationStore`) are for development and
tests only. `MemoryDocPersistence({ maxDocBytes })` refuses an update that makes a document larger
than `maxDocBytes` (default 16 MiB of base64) with a `too-large` error.

### authorizeAwareness

The name, the color and the avatar of a presence state are client data. Without this hook, the
server sets only `state.user.id`, when the session has a user. With the hook, the server relays
the state that the hook gives, so set the id in the hook:

```ts
const server = createDovetailServer<User>({
  authorizeAwareness: (user, room, state) => {
    if (!user) return false
    return { ...state, user: { id: user.id, name: user.name, color: user.color } }
  },
})
```

The hook gets each `awareness` message with a state. False refuses it with `forbidden`. A
`state: null` (the client leaves) does not go to the hook.

Each hook can return a promise. The type parameter of `createDovetailServer<User>` is the type of
your user: `authenticate` gives it, and the other hooks get it.

### onSessionEnd

`onSessionEnd` gets `{ id, user, rooms }` one time, when a connection closes. `id` is the session
id of the `welcome`, and `rooms` are the rooms that the session had joined. Use it to free the
data that your app keeps for a session.

```ts
const server = createDovetailServer({
  onSessionEnd: ({ id, user, rooms }) => sessions.forget(id, user, rooms),
})
```

- The hook runs after the frames of the session that are still in work. So no write of the
  session comes after it.
- An exception of the hook goes to `onError`.
- `latticeServerBridge` gives an `onSessionEnd` hook. Read [Lattice](../integrations/lattice.md).

### handleWrite

`handleWrite` gives a `WriteResult`:

- `{ ok: true }`: the server acks the write, and feeds the op to the other members of the room.
- `{ ok: true, document }`: the server acks the write with the document, and feeds the document.
  The writer rebases its local changes on it.
- `{ ok: false, status, errors }`: the server rejects the write with a 4xx status and JSON:API
  errors. The client rolls the change back, and the write goes to the dead letters.

The write context has `user`, `session`, `id`, `room` and `op`. `id` is the id of the write. The
offline queue sends a write again with the same id after a reconnect, when it did not get the
`ack`. Keep the ids that you applied, and skip a resend:

```ts
const applied = new Set<string>() // In a real app: a table with a unique key.

const server = createDovetailServer({
  async handleWrite({ id, op }) {
    if (applied.has(id)) return { ok: true } // A resend: the change is in the database.
    const document = await save(op)
    applied.add(id)
    return { ok: true, document }
  },
})
```

## Push changes from your code

| Method                    | What it does                                                                                                         |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `accept(transport)`       | Serves one connection: a `ServerTransport` (a `TextSocket`, or the server end of a `FakeHub`).                       |
| `publish(room, document)` | Sends a JSON:API document to the store feed of a room. Gives the cursor.                                             |
| `remove(room, ref)`       | Sends the delete of one record. Gives the cursor.                                                                    |
| `notify(userId, payload)` | Makes, stores and sends a notification. `payload`: `verb`, `actor`, `target`, and an optional `id` and `attributes`. |
| `markRead(userId, id)`    | Sets `readAt`, and feeds the change to the per-user room.                                                            |
| `archive(userId, id)`     | Sets `archivedAt`, and feeds the change.                                                                             |
| `markAllRead(userId)`     | Marks each unread notification as read. Gives the count.                                                             |
| `authenticate(token)`     | The user of a token, with the hook. Null on a refusal or an error.                                                   |
| `notifications`           | The `NotificationStore`.                                                                                             |
| `close()`                 | Closes each connection.                                                                                              |

```ts
server.publish('note:1', { data: { type: 'note', id: '1', attributes: { title: 'Plan' } } })
server.remove('note:1', { type: 'note', id: '2' })
await server.notify('u2', {
  verb: 'commented',
  actor: { type: 'user', id: 'u1' },
  target: { type: 'note', id: '1' },
})
```

Call `publish` when a record changes outside Dovetail, for example in a job or in another API.

## Persistence

The default stores keep their data in memory. The data goes when the process stops. For a real
app, give your own stores:

- `DocPersistence`: `append(room, doc, update)` and `load(room, doc)`. The updates are base64
  strings, in the order of `append`. The server does not read them.
- `NotificationStore`: `add`, `get`, `list`, `update`, `markAllRead` and `unreadCount`, for each
  user.

The server answers a `doc-sync` step 1 with one step 2 for each stored update, in order. With
`mergeUpdates` (for example `Y.mergeUpdates` for Yjs), it sends one merged update. When
`mergeUpdates` throws (for example on a bad stored update), the error goes to `onError` and the
server sends the stored updates one by one.

`validateUpdate(update, { user, session, room, doc })` checks each update before the server
stores and relays it. It gets the bytes. False, or an exception, refuses the update with an
`invalid-message` error. With Yjs:

```ts
import * as Y from 'yjs'

const server = createDovetailServer({
  mergeUpdates: updates => Y.mergeUpdates(updates),
  validateUpdate: update => {
    try {
      Y.applyUpdate(new Y.Doc(), update)
      return true
    } catch {
      return false
    }
  },
})
```

## The HTTP routes

`dovetailRoutes(server)` gives a Hono app. Mount it in your own Hono app to add your own routes:

| Route                          | What it does                                                                                                                                                                                                                   |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /ws`                      | The WebSocket endpoint. It needs the `ws` server of `listen` or of your `serve` call.                                                                                                                                          |
| `GET /sse`                     | The SSE stream. Its first event is `open` with `{ connection }`.                                                                                                                                                               |
| `POST /sse`                    | One client frame, with the `Dovetail-Connection` header (the id of the `open` event) and the `Authorization` header of the stream. 202, or 404 (unknown id), 403 (other `Authorization`). The body limit is `maxMessageBytes`. |
| `GET /notifications`           | A page of the notifications of the user of `Authorization: Bearer <token>`.                                                                                                                                                    |
| `POST /notifications/read-all` | Marks each unread notification as read. The answer is `{ meta: { updated } }`.                                                                                                                                                 |

```ts
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { WebSocketServer } from 'ws'
import { dovetailRoutes } from '@dovetail-ts/server'

const app = new Hono().route('/dovetail', dovetailRoutes(server))
serve({
  fetch: app.fetch,
  port: 3000,
  websocket: {
    server: new WebSocketServer({ noServer: true, maxPayload: server.limits.maxMessageBytes }),
  },
})
```

The routes set no CORS headers. Serve the app and the server from one origin, or use a proxy.

## The server rules

- The server handles the messages of one connection one at a time, in order.
- A join gets its `ack` first, with the cursor of the room. When the join has `since`, the feed
  after that cursor comes next. The server sends no presence state at a join.
- A relay (`doc-update`, `awareness`, the feed of a write) does not go back to its sender.
- After a `leave`, a disconnect or an awareness timeout, the other members get `awareness` with
  `state: null`, when that client sent an awareness state.
- A user can join only the own per-user room. A write of a notification to that room changes only
  `readAt`, `seenAt` and `archivedAt`, and sets each time only when it has no value.
- A notification goes only to a per-user room. The server rejects (403) a write to another room
  that has a `notification` resource, and `publish` throws for it.
- A `leave` of a room that the client did not join gets an `ack`.

## In a browser

`@dovetail-ts/server/browser` has no Node HTTP code and no `ws`. It exports
`createDovetailServer`, `DovetailServer`, the memory stores, and `inPageServer(options)`: a server
core and the client transports of the same page. Demos and stories run a full server with it.
Read [Test support](../testing/test-support.md).

## PartyKit

A PartyServer connection has `send(text)` and `close(code, reason)`, so a `TextSocket` can wrap
it, and `server.accept` serves it. The README of `@dovetail-ts/partykit` shows the party.

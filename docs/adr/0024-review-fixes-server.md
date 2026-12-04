# 0024: Review fixes on the server side

Status: accepted (2026-12-03). It changes parts of ADR 0012 (the SSE route, `worker_pool_size`)
and the version rule of `docs/protocol.md`. These changes were accepted under the autonomous
mandate of the maintainer (2026-12-03).

## Context

The code review and the security review of Dovetail found problems in the Node server, the
protocol, the Ruby gems and the transports. This ADR records how each fix works, and each
decision that the fix needed. The client side of some fixes is the work of other agents.

## Decisions

### The write right covers the doc updates (S1)

`doc-update` and `doc-sync` step 2 change the stored document, so each one needs the `write`
right, as a `write` does. Both servers call `authorize(user, room, 'write')` before they store
or relay the update. A refusal is an `error` with the code `forbidden`.

Awareness needs only the join right. A viewer that cannot write can still show its presence.
The `authorizeAwareness` hook (S9) lets the host refuse or change a state.

The server calls `authorize` for each update. A host with a slow `authorize` must keep a cache.

### A blank token never reaches `authenticate` (S2)

When the host gives `authenticate`, both servers refuse a missing or blank token (only white
space) with `unauthorized`, before they call the hook. The HTTP notification routes use the same
check. The option `allowAnonymous` (Ruby: `allow_anonymous`) gives such a token to the hook as
`undefined` (Ruby: `nil`). Without an `authenticate` hook, nothing changes: each user is null.

The examples of the guide and of the READMEs return nil for a blank token, keep a digest of the
token, and compare it with `secure_compare`.

The conformance cases now send the token `guest` when they need no user, and a new case checks
that a hello with no token and a hello with a blank token get `unauthorized`.

### A notification time goes from null to a value only once (R4)

A write of a notification upsert to the per-user room sets `readAt`, `seenAt` or `archivedAt`
only when the stored value is null. A write never clears a time and never changes a time that
has a value. So a queued mark read with `archivedAt: null` cannot undo a newer archive, and an
old queued mark read cannot move `readAt`. The client has no "mark as unread" or "unarchive"
action, so this rule loses nothing.

A client `write` to a per-user room can also send a partial notification: `type`, `id` and only
the times that change (`readAt`, `seenAt`, `archivedAt`). `parseMessage` and
`Dovetail::Protocol.parse` check each field that is there and require no other field, only in a
client write to a per-user room. A feed still needs the full resource. So the inbox does not
have to send old local values. This is backward compatible: a full resource is still valid. The
conformance case `notification-write-partial` checks it.

### A notification goes only to a per-user room (S3)

Both servers reject (403) a `write` to a shared room when its document has a `notification`
resource in `data` or in `included`. `publish` throws for such a document outside a per-user
room. A server document that `handleWrite` gives is host code, so the server does not check it.
The client part (the inbox reads only the per-user feed) is the work of another agent.

### The host checks doc updates (S4)

`validateUpdate(update, context)` (Ruby: `validate_update`) gets the bytes of each update before
the server stores and relays it. False or an exception refuses the update with an
`invalid-message` error. The guide shows a Yjs check. When `mergeUpdates` throws, the error goes
to `onError` and the sync sends the stored updates one by one, so one bad update cannot block a
document for everyone.

### The write id goes to `handleWrite` (R5)

The write context has `id` on both servers. The offline queue sends a write again with the same
id, so a host can skip a resend. The guide shows the pattern.

### A close waits for the frame in work (R10)

On Node, the close of a session runs through the session queue, after the frames that are still
in work. A join that finds its session closed after the `authorize` hook stops. On Ruby,
`Session#closed` takes the session lock, which is now a `Monitor`: a frame can close its own
session (a bad hello) while it holds the lock. A room with no members and no feed history goes
away at once.

### A leave of a room that is not joined gets an ack

The client sends `leave` for each room that its drain loop held, also when the server refused
the join. Both servers already answered with an `ack`. A conformance case now checks this.

### The `reset` of a join, and cursors that start at the clock (R11)

A join with a `since` that the server cannot replay gets `reset: true` on its `ack`, with the
current cursor and no feed. The client must load the room again (another agent does the client
part). The server cannot replay when `since` is above its last cursor, when the history dropped
ops after `since`, when `since` is not a `c<n>` cursor, or (Rails) when a cache entry expired.

A cursor is still `c<n>`. The first op of a room gets the seq of the clock in microseconds (or
the highest seq of the process, when that is higher). So the cursors of a room that the server
forgot, or of an earlier process, are below the floor of the new room, and the join gets `reset`.
A room with no ops keeps the cursor `c0`. `c0` means "I have nothing", so a join with `c0` gets
the whole history when the room did not drop an op yet. A clock that goes back between two
processes can give an old cursor again. That is the only gap that stays.

The protocol version stays 1. `reset` is an optional field of `ack`. `parseMessage` (TS and Ruby)
accepts an `ack` with fields that it does not know, so an old client ignores `reset` and behaves
as before. The parsers check that `reset` is a boolean when it is there. The conformance case
`join-reset` runs on Node WS, Node SSE and Rails.

A Ruby feed log `since(room, seq)` now gives nil when it cannot replay. A custom feed log of a
host must do the same.

### Memory limits (S5)

- The feed history of a room has a byte limit (`feedHistoryBytes`, Ruby `history_bytes`, 1 MiB)
  next to the op limit.
- The Node server forgets a room with no members: at once when it has no history, else after
  `roomIdleMs` (10 minutes). A relay no longer makes a room. The server timers do not keep a Node
  process alive (`unref`).
- `MemoryDocPersistence` has a limit for each document (`maxDocBytes`, 16 MiB of base64) and
  appends in place (the old code copied the list on each append). An update over the limit gets
  `too-large`. A doc name already has a limit: `maxNameLength` (256) of `parseMessage`.
- The memory stores of Node and Ruby no longer add an entry on a read. The READMEs say that the
  memory stores are for development and tests only. The Ruby `MemoryFeedLog` keeps each room
  that got an op, with its limits, as a development store.

### Slow clients, floods and idle sockets (S6)

The new `limits` of the Node server have safe defaults: `maxConnections` (10000), `maxQueue`
(1000 frames), `maxMessagesPerSecond` (200, with a burst of the same size), `helloTimeoutMs`
(10 s), `pingMs` (30 s) and `maxBufferedBytes` (4 MiB).

- The rate limit and the queue limit are in the server core, so each transport gets them. A frame
  over a limit gets `rate-limited` and the server drops it. The connection stays open. A
  `doc-update` or a `doc-sync` over a limit closes the connection with 1013 instead, because it
  has no id: the client cannot know that the server dropped it, and the reconnect syncs the doc
  again. A dropped awareness state goes again with the next renewal.
- `TextSocket` closes the wire with 1013 when its sink has more than `maxBufferedBytes` waiting.
  The WebSocket sink reads `bufferedAmount` of the `ws` socket. The SSE sink counts the bytes of
  each `writeSSE` until the stream takes them, because the writer of Hono is private.
- The routes ping each `ws` socket and end a socket that gives no pong in one interval. The SSE
  stream keeps its comment heartbeat.
- `dovetailRoutes` closes a WebSocket frame over `maxMessageBytes` with 1009, also when the host
  gives its own `ws` server without `maxPayload`. The README tells the host to set `maxPayload`
  too, because only `maxPayload` stops `ws` before it reads the frame.
- The Ruby gems do not get these limits. ActionCable and the Rack server own the sockets there.

### `broadcasts_dovetail` needs an allowlist (S7)

`broadcasts_dovetail` raises `ArgumentError` without `attributes:` (an allowlist) or `document:`.
The old default sent `as_json` of the record, so each column went to each member of the room. The
generator makes no model, so it does not change. A later docs pass changed the example on the
marketing page (`docs/site/index.html`) to use `attributes:`.

### The cable channel runs the frames of a connection in order (R6)

ActionCable gives each frame of a connection to its worker pool (`send_async`) before the channel
sees it, so a queue in the channel alone cannot restore the order. `CableTransport` now numbers
each frame (`{ frame, seq }`, from 1). `Dovetail::Channel` keeps a frame until each frame with a
lower number ran, then runs the frames that are ready, under one lock. A frame with no number
runs at once. When more than 256 frames wait for a missing number, the channel sends
`rate-limited` and ends the session. The conformance app now uses the default worker pool, so
the suite checks the order. `config.action_cable.worker_pool_size = 1` is no longer needed. This
replaces that part of ADR 0012. The transport is not released yet, so there is no shim for an
old client: a frame without `seq` runs as before.

### A Lattice room name has one meaning (S8)

`latticeRoom(docId, clientId)` throws when an id has a `:`. `parseLatticeRoom(room)` gives
`{ docId, clientId }` for `lattice:<docId>:<clientId>` and null for each other name. The server
bridge uses it, so a presence message for the doc `a:b` cannot pass in the room
`lattice:a:b:c` of the doc `a`. The guide shows `parseLatticeRoom` in the `authorize` hook.

### The identity of an awareness state (S9)

`authorizeAwareness(user, room, state)` (Ruby `authorize_awareness`) gives the state to relay, or
false to refuse it with `forbidden`. Without the hook, when the session has a user and
`state.user` is an object, the server sets `state.user.id` to the id of that user. The name and
the other fields stay client data, and the guide says so. A session with no user (no
`authenticate`) relays the state as it is.

### `authorize` allows only `true` (S13)

Both servers allow an action only when the hook gives `true` (Node: `=== true`, Ruby: `== true`).
A server with `authenticate` and no `authorize` sends one warning at the start through
`onWarning` (default `console.warn`; Ruby `on_warning`, default `warn`). A server with no
`authenticate` does not warn, because it has no users: the demos and many tests are such servers.

### The Ruby parser never raises, and matches the TS parser (S11, S12)

`Dovetail::Protocol.parse` refuses a string that is not valid UTF-8 (`invalid-message`) and
catches each other exception as `invalid-message`. The server calls it inside its `rescue`.
It now counts the length of a name in UTF-16 units, checks the depth of each JSON field from the
field (the root limit of `JSON.parse` is `max_depth + 8`, a guard only), and checks the range of
each field of a date-time. `Date.parse` of V8 checks the range of each field, but not the days of
a month, so both parsers accept `2026-02-31`. `packages/protocol/tests/parity.json` has the cases
that both test suites run. The conformance cases `parse-name-utf16` and `parse-impossible-date`
run them on each server.

### The hello token stays out of the Rails log (S10)

ActionCable logs each action with its data, and `filter_parameters` cannot reach into the string
of a frame. `Dovetail::Channel` overrides the private `action_signature` and replaces the token
of the frame with `[FILTERED]` in that log line. The token stays in the `hello` frame, so the TS
transport does not change. ActionCable still logs the raw command when a command raises; the
channel and the parser do not raise on a frame.

### The SSE connection id goes in a header (S14)

`POST /sse` takes the connection id in the `Dovetail-Connection` header, so the id does not go
to the access logs with the URL. The route `POST /sse/:connection` is gone. Each POST must have
the same `Authorization` header as the stream (403 otherwise). `SseTransport` sends the header,
and the README tells the host to give `Authorization` in `headers`. The transport is not released
yet, so there is no shim for the old route. This replaces the SSE part of ADR 0012.

### One awareness sweep per process (S15)

`Dovetail::Channel` no longer has a periodic timer for each subscription. `Dovetail::Rails.server`
starts one `Concurrent::TimerTask` (each 5 s) when it makes the server, and `reset!` stops it.

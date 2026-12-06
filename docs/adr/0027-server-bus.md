# 0027: A bus between the servers of one app

Status: proposed (2026-12-06)

## Context

A Node server of Dovetail keeps each room in memory: the members, the feed log, the cursors and
the awareness states. Thus each member of a room must connect to the same process. An app that
runs more than one server process cannot use Dovetail:

- A write or a `publish` on one server does not go to the members on the other servers.
- A doc update and an awareness state go only to the members on the same server.
- `notify` on one server does not go to the tabs of the user on the other servers.

A live knowledge base app (Lumberyard) runs on a serverless platform. The platform starts and
stops the instances of the app, and a WebSocket stays on one instance. The app cannot send all
the members of a room to one instance.

The code of `#feed` says: "each room keeps its log in memory; use a shared store to scale out."

## Decisions

- A new server option `bus` takes a `ServerBus` with two methods:
  `publish(message)` and `subscribe(listener)`. The app gives the bus, for example on Redis
  pub/sub or on Postgres LISTEN/NOTIFY. Without a bus, the server works as before.
- A `BusMessage` has three types. Each one has `server`, the id of the server that sends it:
  - `feed`: the ops of a room, after a `publish`, a `remove`, a write, a notification or a
    change of a notification.
  - `doc-update`: a doc update that the server stored, with its `origin` session.
  - `awareness`: an awareness state of a client, or null when the state goes.
- Each server has an `id`. It skips the messages with its own id, so a bus can give a message
  back to its sender (Postgres does).
- A server gives a `feed` message of another server to the members of the room, and adds the ops
  to the log of the room. It does this only when it has the room. With no room, no member and
  no log need the ops.
- A server relays a `doc-update` and an `awareness` message to the members of the room. The
  `doc-update` keeps its `origin`, so the client of the origin knows its update.
- A server keeps a timer for each awareness state of a client of another server, and removes
  the state after `awarenessTimeout` with no update. Thus a server that stops with no removal
  does not leave its states. The clients send their states again before the timeout.
- With a bus, each cursor has the id of the server: `c<seq>.<id>`. A server replays only after
  its own cursors. A join with a cursor of another server gets `reset: true`, and the client
  loads the room again (ADR 0024). Without a bus, the cursors stay `c<seq>`. A cursor is opaque
  to the client, so the protocol does not change.
- The servers do not share the feed log. Each server keeps the log of its rooms in memory, as
  before.
- An error of `publish` goes to `onError`. The members on the same server get the change.
- The app must give the same `docs` (DocPersistence) and `notifications` (NotificationStore) to
  each server. A doc sync on any server then loads each stored update.
- `MemoryServerBus` is a bus in memory, for tests with two servers in one process. It gives a
  copy of each message to each listener in a later microtask, in order.
- `close()` stops the listener of the bus.

## Alternatives

- **A shared feed log** (each op in a store, with one order for all servers). A join on any
  server can then replay. But `publish` must wait for the store, so it cannot give the cursor at
  once, and that changes the API of 1.0. A reload after a move to another server is less
  expensive than this change. A later ADR can add a shared log.
- **One order on the bus** (each server applies its own ops when they come back from the bus).
  This keeps the order of the ops the same on each server. But a write must wait for the bus
  before its `ack`, and `publish` cannot give the cursor at once.
- **Sticky sessions** (each member of a room on one server). The platform of the app cannot do
  this, and a server that stops moves all its rooms.

## Consequences

- A client that connects again to another server loads its rooms again. The `reload` hook of the
  client must be fast. A serverless platform that closes a WebSocket after a time limit causes a
  reload at each such close.
- Two servers can apply the ops of two servers in a different order. When two servers change one
  record at the same time, the members of each server can keep a different version until the
  next change of the record or a reload. The doc updates do not have this problem: a CRDT update
  gives the same result in each order.
- The bus must carry a message as large as the limits permit: `maxMessageBytes` for a doc update,
  and `maxOps` ops for a feed message. Postgres NOTIFY takes 8000 bytes or less, so a bus on
  Postgres must keep a large message in a table and send its key.
- The SSE routes keep each stream in the memory of its server. A `POST /sse` must go to the
  server of its stream. Behind a load balancer with no sticky sessions, use WebSocket.
- Each server adds the ops of the other servers to the logs of its rooms. A room that a server
  keeps after its members leave (`roomIdleMs`) also gets the ops.
- The Rails gems do not change. ActionCable has its own pub/sub adapter.

# 0012: The servers, the transports and the conformance contract

Status: accepted (2026-12-03)

## Context

Milestone M5 builds the Node server, the Rails gems and three transports (WebSocket, SSE and
ActionCable). Both servers must pass one conformance suite (ADR 0001). The protocol leaves
some server rules open: the order of messages, what an opaque server answers to a doc sync,
and how a client lists its notifications.

## Decision

**One core, thin adapters.** The Node server core (`createDovetailServer`) takes a
`ServerTransport` for each connection with `accept(transport)`. The WebSocket endpoint, the SSE
endpoint and the in-page `FakeHub` are adapters. The Ruby gem has the same shape:
`Dovetail::Server` and `Dovetail::Session`, and the ActionCable channel is a wrapper.

**Order of messages.** The server handles the messages of one connection one at a time, in
order. A conformance case expects the next message on a connection, so:

- A join gets its `ack` first. Then, when the join has `since`, the server sends the feed
  after that cursor.
- The server sends nothing else at a join. It sends no presence snapshot.
- A relay (`doc-update`, `awareness`, the feed of a write) never goes back to the sender. The
  sender of a write gets the `ack`, with the cursor.
- After a `leave`, a disconnect or an awareness timeout, the other members get `awareness`
  with `state: null`, but only when that client sent an awareness state.

**Doc sync on an opaque server.** The server stores the updates of each document and does not
read them. It cannot make a diff from a state vector. It answers `doc-sync` step 1 with one
step 2 for each stored update, in order. CRDT updates are idempotent, so a client can apply an
update that it already has. With no stored update, the server sends one step 2 with an empty
`update` (`""`). A client skips an empty update. A host can give `mergeUpdates` (for example
`Y.mergeUpdates`), and then the server sends one step 2 with the merged update. A step 2 from
a client is an update: the server stores it and relays it as a `doc-update`.

**Notifications.** `notify(user, payload)` makes a `notification` resource, stores it in the
notification store and publishes it to the per-user room. A `write` of an upsert of a
notification to the own per-user room changes only `readAt`, `seenAt` and `archivedAt`. The
server acks it with the stored notification, and the other tabs of the user get the feed. The
list of older notifications and "mark all as read" are HTTP endpoints next to the socket
endpoints, because the protocol has no message for them. A user can join only the own
per-user room, whatever the host `authorize` hook answers.

**SSE.** `GET /sse` opens an event stream. Its first event is `open`, with a connection id
from `crypto.randomUUID()`. The id is a secret. The client sends each frame with
`POST /sse/<id>`, one frame per request, in order. Each server frame is one `message` event.

**ActionCable.** Each frame is the string field `frame` of the cable data, both ways. The gem
checks the size of the string before it parses the JSON. The rest of the Rails design:

- `receive` is the only action of `Dovetail::Channel`. The callbacks are private, and the
  session writes through a `Sink` object, because each public method of a channel is an
  action that a client can call.
- A relay goes through `ActionCable.server.broadcast` on `dovetail:<room>` (`CableFanout`), so
  it reaches the members in each process. The broadcast names the session of the sender
  (`except`), and the channel of that session skips it.
- The feed cursors come from `Rails.cache` (`CacheFeedLog`), so the web processes and the cable
  processes give the same cursors. The cache must have an atomic `increment`.
- The notifications stay in the database (`RecordNotificationStore`, from the generator), so
  each process sees the same notifications.
- ActionCable runs the actions of one connection on a worker pool, so two frames can run in a
  different order. An app that needs the order sets `config.action_cable.worker_pool_size = 1`.
  The dummy app of the conformance suite does this.
- Limit: with the Redis adapter, `stream_from` subscribes after the `ack` of a join goes out.
  A feed in that short time does not reach the new member. The async adapter of the suite does
  not show this, so the suite does not test it.

**The WebSocket client.** A browser socket takes only the close codes 1000 and 3000-4999. The
client closes a socket for the protocol code 1007 with 4007 on the wire, and its `CloseInfo`
still has 1007.

**The conformance contract.** A case can only send and expect messages. So each server under
test installs the same fixture hooks (`packages/conformance/README.md`): the token of a user,
a forbidden room, a write rule and a notify rule. The Node suite starts its own Node server.
The Vitest global setup of the conformance suite starts the dummy Rails app, so
`scripts/gate.mjs` does not change.

## Consequences

The protocol does not change, and its version stays 1. `docs/protocol.md` has a section for
these server rules. A server with a CRDT engine can answer step 1 with a real diff, and a
client accepts both forms.

Changed by ADR 0024: the SSE route is `POST /sse` with the `Dovetail-Connection` header, the Rails
channel orders the frames itself (`worker_pool_size` is no longer needed), and an optional field
that an old receiver can ignore does not change the protocol version.

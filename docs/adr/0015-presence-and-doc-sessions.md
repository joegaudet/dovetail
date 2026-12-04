# 0015: Doc sessions, presence rooms and the liveness of the connection

Status: proposed (2026-12-03)

## Context

The core client had the connection, the ledger and the queue (ADR 0011). It had no code that
syncs a CRDT document over the protocol, and no presence API for the M4 components. The
protocol `awareness` message has no `doc` field, so the protocol does not say which document
of a room an awareness state belongs to. ADR 0011 also said that the queue has no ack timeout.

## Decisions

### The ack timeout and the heartbeat

- Each request (`write`, `join`, `leave`, `ping`) fails with a retryable `NetworkError` when no
  answer comes in `ackTimeout` (default 15 s, on the clock of the connection). This replaces
  the decision "The queue has no ack timeout" of ADR 0011. The queue sends the write again with
  the same id, so the server can see the resend.
- The timer belongs to one send. A late timer of a first send does not fail a resend with the
  same id.
- The connection sends the protocol `ping` each `heartbeatInterval` (default 30 s) while it is
  open. A ping with no `pong` in `ackTimeout` moves the connection to Reconnecting. The protocol
  and the servers already had `ping` and `pong`, so they do not change.
- `SyncClient.stop()` waits for the send in flight and its queue work, then gives the leader
  lock to another tab. It does not wait for a join, because a join can wait for a reconnect
  that never comes.

### Room holds

`Connection.retain(room)` counts the holders of a room. The connection leaves the room when
the last holder releases it. The sync client, the doc sessions and the presence rooms use it,
so one of them does not leave a room that another one still uses (for example the store feed
and the body document of `note:1`). `Connection.onJoin(room, listener)` runs after each join
ack, also after a reconnect. When the room is joined at the call, it also runs once, in a
microtask, so a part that holds a room after another part joined it still starts.

### Doc sessions

- After each join ack, `DocSession` sends `doc-sync` step 1 (`syncStep1`), and applies each
  step 2 answer (`applySyncStep`). It skips an empty step 2, as the server rules say. It answers
  a step 1 from the server with a step 2.
- Each local update goes to the `DocStorage` first, and then to the server as a `doc-update`
  when the room is joined. A `doc-update` has no ack, and an update can go into a socket that
  closes before the server gets it. So the session keeps each local update, not only the
  offline ones.
- After each join, the session sends each stored update again, then a `ping`. The server
  handles the messages of one connection in order, so at the `pong` it has the updates. The
  session then clears the storage, but only when no local update came during the ping.
  `synced` is true after this. CRDT updates are idempotent, so a resend is safe. The server
  can store a resent update twice.
- The updates from the server and from the storage have one origin, and the session does not
  send them again or store them again.
- `start()` applies the stored updates of an earlier page before the join.

### One awareness for each room

The `awareness` message has no `doc` field. A room has one awareness:

- A room with a document: the `DocSession` connects the room awareness to
  `handle.awareness`. So a room has one document with a doc session. An app that needs more
  documents in one place puts each one in its own room, or adds an option that turns the
  awareness off for the other doc sessions (not done now).
- A room without a document: `PresenceRoom` makes a `JsonAwareness` and connects it.
- `PresenceRoom` can also use the awareness of a doc session (`awareness` option). It then
  does not join the room, and it keeps the other fields of the state (the editor carets).

`linkAwareness` connects one room to one `DocAwareness`:

- The remote ids are the session ids of the protocol (`clientId` of the relay).
- After each join, it sends the local state, because the server sends no states at a join.
- When a client that it does not know sends a state, it sends the local state again, so the
  new client gets it.
- It sends the local state again each 15 s, before the awareness timeout of the server (30 s).
- When it stops on a room that another holder keeps, it sends `state: null`, so the other
  clients remove the state at once.
- A remote `state: null` removes the client. When the connection drops, it removes all remote
  states, because the server gives new session ids after the reconnect.

### Presence rooms

- The state of a client is `user` (`{ id, name, color, avatarUrl? }`), `status` (`online` or
  `away`), `typing`, `pointer` and other JSON fields. `user` is the same field that the Tiptap
  carets use, so the carets and the avatars show the same user.
- The pointer field is `pointer`, not `cursor`, because the Yjs carets of `@tiptap/y-tiptap`
  use the awareness field `cursor` for the editor selection.
- The pointer is relative to a container that the component chooses. The sends are throttled
  (`pointerThrottle`, default 50 ms), and the last position is always sent.
- The status is `away` after `awayAfter` (default 60 s) with no `activity()`, `setPointer()`
  or `typing()`. The core adds no DOM listeners. The component calls `activity()`.
- Typing stops `typingTimeout` (default 3 s) after the last `typing()`.
- Remote states are not trusted. `readPresence` checks each state: a state with no valid user
  is not a peer, and a field that is not valid gets its default.
- `state` is a new object after each change, and `subscribe` runs after each change.

### JsonAwareness

`JsonAwareness` is in `@dovetail-ts/crdt` now. The Loro and Automerge engines and the presence
rooms import it from there. This does the last consequence of ADR 0014.

## Consequences

- The protocol and the servers do not change. The protocol version stays 1.
- The core tests run the doc sessions and the presence rooms against the real server core
  (`createDovetailServer`) on the FakeHub, with the Yjs and Loro engines.
- An offline client sends its stored updates after each reconnect, until a ping confirms them.
  The server can store an update more than one time. A host with `mergeUpdates` removes the
  copies.
- A heartbeat makes one ping each 30 s for each connection.
- An open connection always has a timer (the heartbeat), and a linked awareness has one too.
  `FakeClock.runAll()` throws on a timer that sets itself again, so a test that uses it sets
  `heartbeatInterval: 0`, or uses `tick`.
- A join that gets no ack in `ackTimeout` on an open connection waits until the next
  reconnect.

Changed by ADR 0023: `destroy()` sends `state: null` before it leaves the room, a doc session clears
only its own IndexedDB rows, and `readPresence` accepts only a `#rrggbb` color and an `https:`
avatar URL.

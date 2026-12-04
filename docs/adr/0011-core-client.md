# 0011: The client core: connection, ledger and queue

Status: accepted (2026-12-03)

## Context

Milestones M1 and M2 build `@dovetail-ts/core` and `@dovetail-ts/warp-drive`. ADRs 0001, 0004,
0005 and 0007 give the decisions. Some details were not in them. This ADR records them.

## Decisions

### Connection

- `Connection` takes a transport factory (`transport: () => ClientTransport`), not one
  transport. A transport cannot open again after it closes, so each attempt needs a new one.
- The life cycle is a Switchyard statechart (`ConnectionMachine`). The machine has the
  transitions. The connection does the work in hooks. The backoff timer and the handshake
  are `@invoke` actors, because `@after` uses one clock for the whole class, and each
  connection has its own clock.
- The backoff doubles from `base` (500 ms) to `max` (30 s). The jitter gives a delay between
  half the step and the full step. The queue retry uses the same function.
- The connection calls `getToken()` before each attempt. An `unauthorized` error is the sign
  that the token expired: the connection closes, and the next attempt gets a new token.
- `unsupported-version` (in an error, or a welcome with a version that the client does not
  know) is fatal: the state goes to Closed, with no retry.
- The connection does not call `parseMessage` again. Each transport calls it (the `Transport`
  contract), so a frame that is not valid never gets to a subscriber.
- After each open, the connection joins each room again with the last feed cursor. With
  `joinUserRoom`, it also joins the per-user room of the welcome user.
- A write error with the code `forbidden`, `invalid-message` or `too-large` becomes a reject
  (403, 400, 413), because a retry cannot fix it. Other error codes are network errors.

### Ledger

- The ledger is in core and knows only a `StoreSink` (`apply(op)`, `peek(ref)`). The
  WarpDrive package implements the sink. Other stores can implement it too.
- The ledger keeps a base only for the records that have pending changes. It reads the base
  from the store (`peek`) before the first local change of a record. Feed ops of the other
  records go to the store as they are.
- All server ops of a subscribed room go through the ledger. A direct push would overwrite
  the optimistic changes.
- A temporary id maps to the server id when the ack document has the same type and a
  different id than the create. The ledger and the queue then change the id in each pending
  write.

### Queue

- The id of a queued write is also the id of its `write` message, so a server can see a
  resend after a lost ack.
- A write depends on each earlier write (or dead letter) that changes a record that it
  changes or points to. The queue sends one write at a time, in order, and skips a write
  that waits for a dead letter.
- A discard removes the dead letter and each write that depends on it, at any depth. Their
  changes roll back. Without this, those writes wait for ever.
- Each queued write keeps the store state of its records before the write (`base`). After a
  reload the store can be empty, so a rollback uses this state and does not remove a record
  that is on the server.
- The queue has no ack timeout. A write that gets no answer on an open connection stops the
  drain until the connection closes. Add a timeout if a server or a transport can lose an
  answer and keep the connection open.
- `SyncClient.subscribe` counts the subscribers of each room. It leaves the room when the last
  one stops.
- The write queue, the dead letters and the doc updates (`IndexedDBDocStorage`) are in one
  IndexedDB database (`openDovetailDB`).
- The sync client takes the Web Locks and the BroadcastChannel as options, so tests can run
  two tabs in one page. The leader sends the answers to the other tabs, and each tab updates
  its own ledger.

### WarpDrive

- `storeSink(store)` pushes each document with the `store.push` overload that fits its data,
  and keeps only the `related` and `self` links, because those are the links that WarpDrive
  types accept. A delete unloads the record (`peekRecord`, then `unloadRecord`).
- The Millwork binding (M8) uses the `codec` option: a function that changes each document
  before the push.

## Consequences

The Ember addon wraps `SyncClient.state` and `onChange` to make them reactive. The number
0011 can also be in use by another agent; rename this ADR at the merge if two ADRs have it.

Changed by ADR 0023: a join with `since` keeps that cursor at the `ack`, a failed join rejects its
waiters, the ledger takes the store state as its base, and listener errors go to `onError`.

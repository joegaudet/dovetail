# 0019: The Workbench integrations and the inspector

Status: proposed (2026-12-03)

## Context

Milestone M8 builds `@dovetail-ts/integrations` (one entry for each Workbench library) and
`@dovetail-ts/inspector`. ADR 0004, ADR 0010 and ADR 0011 give the general decisions. This ADR
records the details.

## Decisions

### Dependencies

- Each entry types its library structurally, or with `import type`. No entry loads a peer at
  run time, so an app that does not install a library can still load the other entries.
- `@switchyard-ts/inspector` is not installed. The README shows the one line
  `connectInspector(connection.machine, inspector)`, because `connection.machine` is a
  Switchyard `Machine`. The entry adds only `readConnection` and `transitionLog`.
- `@benchdog-ts/core` is a dev dependency of the package for the tests (it was in the lockfile
  already).

### Switchyard

- `transitionLog` reads the `@xstate.microstep` events of `machine.inspect`. A root transition
  (`close`) has no source, so the log keeps the last state and uses it as `from`.
- The log keeps the last 100 entries by default, because a connection reconnects for the life of
  the app.

### Millwork

- WarpDrive keeps raw JSON in its cache, and the schema fields hydrate on read. So
  `millworkCodec` does `serialize(hydrate(raw))`. It makes one wire form, and a bad value
  becomes null. It does not put hydrated values in the store.
- The codec must give the same result on its own output, because the ledger pushes the base of a
  record through the sink again on a rollback. The tests check this.
- A shape keeps the local edit of the user over the remote value. A reject puts the server state
  back as the remote value, so the edit stays. `rollbackShapes` calls `rollback()` on the shapes
  of each record of a new ledger error. The app gives the shapes, because the ledger does not
  know the records. `SyncClient.retry(id)` dismisses the error and sends the write again with
  the same id, so the binding compares with the errors of the last change, not with all the ids
  that it saw.
- The tests use the real Millwork core: its codecs, and a `Slot` with a binding that reads the
  remote value from the store, as the WarpDrive adapter does. A real WarpDrive store does not
  load in the tests. In Vitest, Node loads `@warp-drive/core`, which imports `@ember/debug`. In
  the test app, the Babel config has no WarpDrive build config. Both are shared files.

### Benchdog

- The browser client has no method that sets the values, and its `live` option uses an
  EventSource on `/stream`. `liveFlags` calls `client.refresh()` for each change in the room and
  after each reconnect.
- `liveFlags` uses `connection.retain` and `onFeed`, not `SyncClient.subscribe`. The change
  documents must not go into the store, which has no schema for them.
- Benchdog has real hooks for the server side, so the host does not call a function itself:
  the `ChangeFeed` (`feed` of `createAdminApi`), the `ApprovalStore` (`approvals`), and the
  `FlagStore` write with the audit action `schedule.apply`. The wrappers use a `Proxy`, so the
  other methods of the store stay as they are.

### Lattice

- The M0 interface `LatticeCollabLike` (`send` and `subscribe`) did not match Lattice. A
  `CollabSession` takes a `Transport` with `send`, and the host calls `receive`, `open` and
  `close`. The entry now has `CollabSessionLike` and `DocServerLike`, from the Lattice source.
- The protocol has no message type for other data. A Lattice message goes as a `write` of a
  `lattice-message` record, and comes back on the store feed. The server bridge handles the
  write in `handleWrite`.
- The Lattice server sends the snapshot, an ack and a reject to one client only, and a feed
  goes to each member of a room. So each client has its own room
  (`lattice:<docId>:<clientId>`). The fed copy of a write goes to the other members of the
  room, and there are none.
- The host `authorize` hook sees only the room. So the server bridge refuses (403) a message
  whose `docId` and `clientId` are not the ones of its room. A presence message has no client
  id, so its `docId` must be the doc of the room.
- After a reconnect, the connection joins the client room again with its cursor, so the
  missed messages come again. The session ignores `ops` with a `seq` that it has, so a replay is
  safe.
- The client bridge does not use the write queue. The session keeps its pending ops and sends
  them again on `open()`, so the queue would send them two times.
- The server has no hook for the end of a session. The host calls `bridge.close(room)`, or the
  Lattice presence timeout removes the client. (ADR 0021 adds `onSessionEnd`.)
- `liveRows` sends each transaction in a microtask, after the other feed listeners. Then
  `rowOf` reads the record that the store feed of the host put in the store.
- `liveRows` remembers the ids of the rows that `getRows` gave. Lattice ignores an update of a
  row that it does not know, so an upsert of a new id is an `add`.

### The inspector

- The inspector depends on `@dovetail-ts/integrations` for `readConnection` and
  `transitionLog`. That entry loads no Switchyard code at run time.
- The panel does not contain the `SwitchyardDebug` chart. Its layout is slow, and the axe audit of
  the stories checks its colors. The README shows how to add it.
- The inspector does not depend on `@dovetail-ts/ember`. It takes the `dovetail` service, or a
  `connection` and a `sync` client, by their shape (as ADR 0016 does). The presence rooms and
  the doc sessions come as arguments, because the connection does not list them.
- The connection does not show the number of holders of a room (`#holds` is private). The panel
  shows each room with its feed cursor. A public `Connection.holders(room)` in core would add
  the count.
- `SyncState.queued` is a count, so the panel shows the count of the queue and the list of the
  dead letters.

## Consequences

- A real WarpDrive store test needs a change of shared files: `server.deps.inline` for
  `@warp-drive/*` in the root Vitest config, or the WarpDrive build config in the Babel config of
  the test app. (ADR 0021 changes the root Vitest config.)
- A server hook for the end of a session would let the Lattice bridge close the Lattice
  connection itself.
- The server keeps up to `feedHistory` (1000) feed ops for each room. Each Lattice client room
  keeps its messages, also the snapshots, so a busy sheet uses more server memory.

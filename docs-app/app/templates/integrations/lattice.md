# Lattice

`@dovetail-ts/integrations/lattice` connects Dovetail to the Lattice grid: live rows, presence on
cells, and a transport bridge for the Lattice collab layer.

Lattice (`@ember-lattice/*`) is not on npm yet. The entry types against local interfaces, and the
Lattice classes fit them. When Lattice is on npm, the same code works with the real classes.

## Live rows

`liveRows(source, { connection, room, type, rowOf })` adds live updates to a Lattice
`DataSource`, for example of `warpDriveDataSource`. The result has `subscribe`, and its
`capabilities.push` is true.

```ts
import { warpDriveDataSource } from '@ember-lattice/data-warp-drive'
import { liveRows } from '@dovetail-ts/integrations/lattice'

const source = liveRows(warpDriveDataSource({ store, buildRequest }), {
  connection,
  room: 'notes',
  type: 'note',
  rowOf: resource => store.peekRecord(resource.type, resource.id),
})
```

- Each upsert of `type` in the store feed of `room` is an `update` of a row that the grid
  loaded, or else an `add`. Each delete is a `remove`. The feed of other types does not change
  the grid.
- The rows go to the grid in a microtask, after the other feed listeners. So `rowOf` reads the
  record that the store has now.
- Also put the feed in the WarpDrive store (`sync.subscribe(room)`), so the rows that the grid
  loads again are new.

## Presence on cells

- `setCell(presenceRoom, { row, col })` sets the cell that the local user edits. Give `null` when
  the user stops. A cell of a sheet also has `sheet`.
- `cellPresence(state.peers)` gives the peers on each cell, by `cellKey(cell)`. Show a dot for
  each peer on the cell.
- Remote states are not trusted, so `cellPresence` ignores a `cell` field that is not valid.

Read [Presence](../features/presence.md) for the presence room.

## The transport bridge

The bridge sends the Lattice collab messages through Dovetail. The app then has one connection,
one auth hook and one offline state. A Lattice message goes as a write of a `lattice-message`
record, and comes back on the store feed.

### The client

Each Lattice client has its own room, `latticeRoom(docId, clientId)`, because the Lattice server
sends some messages (the snapshot, an ack, a reject) to one client only.

```ts
import { CollabSession } from '@ember-lattice/collab'
import { latticeBridge, latticeRoom } from '@dovetail-ts/integrations/lattice'

const clientId = crypto.randomUUID()
const bridge = latticeBridge(connection, latticeRoom('sheet-1', clientId))
const session = new CollabSession({ doc, transport: bridge, docId: 'sheet-1', clientId })
const stop = bridge.attach(session)
```

- `attach` opens the session after each join of the room, and closes it when the connection is
  not open. `stop()` stops it and releases the room.
- The messages do not go through the write queue. The session keeps its pending ops and sends
  them again on each `open()`.
- After a reconnect, the client joins the room again with its cursor, so the missed messages come
  again. The session ignores the ops that it has.

### The server

`latticeServerBridge({ docServer, server, next })` gives the `handleWrite` hook and the
`onSessionEnd` hook of the [Node server](../servers/node-server.md). A Lattice message goes to the
Lattice doc server, and the other writes go to `next` (default: an ack).

```ts
import { createDocServer } from '@ember-lattice/server'
import { createDovetailServer } from '@dovetail-ts/server'
import { latticeServerBridge, parseLatticeRoom } from '@dovetail-ts/integrations/lattice'

const bridge = latticeServerBridge({
  docServer: createDocServer({ store, engine }),
  server: { publish: (room, document) => dovetail.publish(room, document) },
  next: write => applyWrite(write),
})
const dovetail = createDovetailServer({
  handleWrite: write => bridge.handleWrite(write),
  onSessionEnd: session => bridge.onSessionEnd(session),
  authorize: (user, room) => {
    if (!room.startsWith('lattice:')) return canAccess(user, room)
    const parsed = parseLatticeRoom(room) // { docId, clientId } or null
    return parsed !== null && canOpen(user, parsed.docId)
  },
})
```

- The `authorize` hook must let a user join and write only the `lattice:` rooms of the docs that
  the user can open. Read the doc id with `parseLatticeRoom(room)`. It gives null for a room
  name that is not `lattice:<docId>:<clientId>`.
- `latticeRoom(docId, clientId)` throws when an id has a `:`, so a room name has one meaning
  only.
- The bridge refuses (403) a Lattice message to a room that is not a `lattice:` room. It also
  refuses a message whose doc and client are not the ones of its room.
- Each client room has one Lattice connection, also after a reconnect, so the session goes on
  with its seq.
- When a connection closes, `onSessionEnd` closes the Lattice connection of each client room of
  that session, as the Lattice socket server does when a socket closes. It does not close a
  connection that a newer session uses, because a reconnect can write before the end of the old
  session arrives.
- `bridge.close(room)` closes the Lattice connection of one client room.
- A message is one Dovetail message, so a snapshot must be smaller than `maxMessageBytes`
  (default 1 MB).

# 0023: Review fixes in the core client

Status: accepted (2026-12-03)

## Context

A code review and a security review found faults in `@dovetail-ts/core`. Some of them can lose
data: feed ops after a drop, doc updates of another tab, and the writes of the queue. This ADR
records the decisions of the fixes. The server, Ruby and notification findings are in a later
change.

## Decisions

### The cursor of a join

A join with `since` keeps that cursor at the `ack`. Both servers send the `ack` with the head
cursor first, and then the replay. The replay feed messages move the cursor. When the socket
drops before the replay, the next join asks for the same ops again. A join without `since`
takes the cursor of the `ack`. One private method (`#joinCursor`) holds this decision, so a
later `reset` answer of the server can change it in one place.

### A failed join

A join reject (`forbidden`) and a join error while the connection stays open (`rate-limited`,
`internal`, or no answer in `ackTimeout`) reject the waiters. The room entry stays, so a held
room joins again after a reconnect. The next `join()` sends the join again, because the entry
has no join in flight. A drop does not reject the waiters: the next open joins again. The sync
client thus dead-letters each write to a forbidden room with a 403, and sends the writes of the
other rooms.

### The leader holds the room of a write only for the send

The drain loop calls `retain(room)` once for each room that it sends to, and releases each hold
when the loop ends. A room that nothing else holds is left after the send.

### Temporary ids

`SyncClient.write` remaps the op with the id map of the ledger before the queue gets it. The
drain loop remaps each write again before it sends it, for a write that came between the
queue remap and the ack in the ledger. `ledger.ack` of the write of another tab now records its
temporary id too, so the leader and each tab know each mapping.

A leader change between an ack and a later write can still lose a mapping: the new leader did
not see the ack. The window is small, and the queue remap of the old leader covers each write
that was in the queue at the ack.

### The ledger base

`ledger.apply` takes the store state of a record first. The `base` of the queue is used only
when the store does not have the record, for example after a reload. Thus a retry after newer
feed data rolls back to the newer data.

An ack document that does not have each resource of the write keeps the local change of the
other resources. It does not roll them back.

### Doc updates of other tabs

All tabs share the `docs` rows of IndexedDB. `IndexedDBDocStorage` records the primary key of
each row that it appends or loads, and `clear` removes only those rows. A doc session sends each
row that it loaded, so the server has them at the pong. A row that another tab appends after
the load stays. The `DocStorage` interface does not change. Its doc comment tells a shared
storage to do the same. `MemoryDocStorage` is not shared, so it does not change.

### The order of `destroy()`

`DocSession` and `PresenceRoom` release the room after `linkAwareness` sends `state: null`. The
server refuses an awareness message of a session that left the room, so the old order set
`connection.error`.

`PresenceRoom.destroy()` on the awareness of a document keeps `user`, because the editor carets
use it for the name and the color.

### Listener errors

The connection calls each listener in a `try`. An error goes to the new option `onError`
(default `console.error`), and the other listeners still get the message. So a doc update that
the engine cannot apply does not stop the other listeners or the doc session.

### Remote presence values

`readPresence` accepts a color only as `#rrggbb`, and shows gray (`#6b7280`) for another value.
It keeps `avatarUrl` only for an `https:` URL. `extra` never has the keys `__proto__`,
`constructor` or `prototype`, and `Object.fromEntries` makes it, so a key cannot set the
prototype. `PresenceRoom.set` also skips these keys.

Changed after the review fixes: `readPresence` now uses `isHexColor` of `@dovetail-ts/core`. It
accepts a hex color in four forms: `#rgb`, `#rgba`, `#rrggbb` and `#rrggbbaa`. The components
of `@dovetail-ts/ember` use the same function, so the client has one color rule. Give `#rrggbb`
when the app uses the Yjs carets of Tiptap: they accept only that form.

## Consequences

- A host that gave a CSS color name or a relative avatar URL must change it. Remote peers now
  see gray or no avatar. A 3-digit color is valid again since the change above.
- A write to a room that nothing holds now sends a `leave` after the send.
- The servers must send the replay of a join with `since` after the `ack`, as they do now.

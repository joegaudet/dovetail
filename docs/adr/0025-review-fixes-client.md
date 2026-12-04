# 0025: Review fixes on the client: notification trust, small writes and safe presence values

Status: accepted (2026-12-03)

## Context

The code review and the security review of Dovetail found four problems on the client side
(C1 to C4). This ADR records the decisions of the fixes. The server agent fixes the server part
of each problem. It changes decisions of ADR 0009, 0013, 0016 and 0018.

## Decisions

### C1: only the per-user room adds a notification

The sync client sends the ops of all its rooms into one sink. Before this fix, the inbox took
each `notification` resource of the sink, also from `included` and from any room. A peer in a
shared room could make a false notification and a toast.

- `inbox.connect(client)` holds the per-user room with `connection.retain(room)` and reads its
  feed with `connection.onFeed(room, fn)`. It gives each op to `client.ledger.receive(op)` in a
  trusted window. It does not call `client.subscribe(room)` any more, so each op goes through the
  ledger one time.
- The HTTP pages go through the ledger in the same trusted window.
- Outside the trusted window, the sink does not add a notification, and does not delete one.
- Outside the trusted window, a notification resource with a known id changes only `readAt`,
  `seenAt` and `archivedAt`. The local writes, their acks, their rollbacks and the acks of the
  writes of other tabs come through this path. They change only these fields.
- The inbox gives each op to the inner sink (the store) as before. The store is the concern of
  the host.

The limit: a peer that knows the id of a notification can change its read, seen or archived time
on the screen of the user, until the next trusted change of the record. The ids are random UUIDs
by default, and the server agent makes the servers refuse a notification resource in a write to
a shared room.

A second limit: the inbox drops a notification that it does not have, also from an ack. Before
this fix, an ack (from the leader or from another tab) of a notification that is not loaded
caused a refresh of the hidden unread count. Now the count of that tab changes only with the
next page, the next feed op or the next count refresh.

### C2: a mark read or an archive sends only what it must

Before this fix, `markRead(id)` and `archive(id)` sent all the fields of the local copy. A queued
mark read could send `archivedAt: null` after an archive on another device, and set the archive
back. The server agent makes the server apply only a change from null to a value of `readAt`,
`seenAt` and `archivedAt`.

The write now has `type`, `id`, `relationships`, `verb`, `createdAt`, `readAt`, `seenAt` and the
changed field. `parseMessage` needs `readAt` and `seenAt` in each notification resource, and lets
`archivedAt` be absent. So a mark read does not send `archivedAt`.

The limit: an archive still sends the local `readAt` and `seenAt`, and a mark read still sends the
local `seenAt`. Until the ack, the ledger shows these old values on top of a newer feed. The
server ignores a null value, so the server state is correct. To remove the limit, the protocol
must let a write to the per-user room leave out `readAt` and `seenAt`. That is a protocol change,
and this fix does not make it.

Changed after the review fixes: the server agent added this protocol change (ADR 0024, R4). A
client write to a per-user room can send a partial notification. The inbox now sends a mark read
as `{ type, id, attributes: { readAt } }`, and an archive as
`{ type, id, attributes: { archivedAt } }`. Mark all as read offline sends the same shape for
each item. The ledger merges the time into the local record. Thus the limit above is gone: a
write does not send old local values of the other times.

### C3: remote presence values do not reach a style or an image unchecked

The name, the color and the avatar URL of a peer come from that peer. The core agent checks
them in `readPresence`. The components check them again:

- `safeColor(color)` of `@dovetail-ts/ember` lets only a hex color through (`#rgb`, `#rgba`,
  `#rrggbb` or `#rrggbbaa`). Another value becomes gray (`#6b7280`). `LiveCursors` puts only
  this value in its `--dovetail-cursor` property, because a custom property takes any value,
  also `url(...)`. The avatar stack gives only this value to each person.
- The avatar stack gives an image only a URL that `@allowAvatarUrl` allows. The default,
  `isSafeAvatarUrl`, allows only an `https:` URL. A relative URL resolves against the page, so
  `/ann.png` passes on an `https:` page, and not on an `http:` page. A `javascript:`, a `data:` or
  an `http:` URL shows the initials. A same-origin rule is not used: on a page with an opaque
  origin (a sandboxed frame), a `data:` URL has the same origin `null`.
- The Loro binding gives `LoroEphemeralCursorPlugin` its own `createCursor`. The default caret
  of `loro-prosemirror` writes the remote color into a `style` string with no check. The new
  caret checks the color with the same rule and sets the DOM properties. The Yjs binding needs no
  change: `@tiptap/extension-collaboration-caret` checks the color and sets the properties.

### C4: comment authors and presence names are client data

The Tiptap extension sets the `by` of a comment on the client. The CRDT document is data of all
the peers, so a cheap client check is not possible. The Tiptap README and the guide now say that
comment authors and presence names are not a verified identity, unless the host checks them on
the server (the `authorizeAwareness` hook of the server agent, and its own checks of the thread
data).

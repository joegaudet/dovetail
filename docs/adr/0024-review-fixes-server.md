# 0024: Review fixes on the server side

Status: accepted (2026-12-03)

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
action, so this rule loses nothing. The client does not need to change: it can send the whole
record, as it does now.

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

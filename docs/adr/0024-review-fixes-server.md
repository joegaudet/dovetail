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

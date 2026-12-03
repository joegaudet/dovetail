# 0020: Hardening after the M4 wave: tab echo, stop, early edits and the browser server

Status: accepted (2026-12-03)

## Context

The agents of the milestones M1 to M4.5 reported open items. This ADR records the decisions of
the fixes. ADR 0011, 0016 and 0018 point here.

## Decisions

### Each tab shows each write

The server does not feed a write back to the connection that sent it. When the leader tab sends
the queued write of another tab, the leader and the other tabs have no pending change with that
id. `OptimisticLedger.ack(id, document?, op?)` now applies the ack document (or else the op) as a
server op when it has no pending change `id`. The leader passes the op of the write, and the
`ack` message between tabs carries the op. The tab that made the write rebases as before. The
notification inbox does not listen to the acks any more.

A tab that is not the leader can get the feed of a later change before the `ack` message of the
leader. Then the older ack state can show until the next change of the record. The window is
short, because both arrive in the same tasks.

### `SyncClient.stop()` waits for each queue read

The drain loop and each state refresh go in a set of work in progress. `stop()` waits until the
set is empty. After it, the host can close the database. The Ember service closes it.

### A local edit before `DocSession.start()`

The session listens to the document in its constructor. A local update before `start()` goes to
the storage, and the first join sends it. `start()` loads the storage in the same chain as the
appends. `IndexedDBDocStorage` takes a promise of the database, so the Ember service makes the
session at once.

The editor still mounts only after the session starts. The early mount loses no edit now. But
in the render tests it made the carets of the peers flaky (2 failures in 3 runs of the suite,
none in 8 runs of the test alone), and the cause is not known. Remove the gate when the cause is
known.

### A browser entry of the server

`@dovetail-ts/server/browser` exports the server core, the memory stores and `inPageServer()`.
It has no Node HTTP code and no `ws`. `inPageServer(options)` gives the server, a `connect()`
transport factory and an online switch (`network`), so app code (the stories, the demo of M9)
runs a full server with no import of the test support. `FakeHub` stays in the test support for
the tests, with its slow and flaky modes. The notification demo is in
`test-app/app/stories/notifications/demo.ts`.

### Mark all as read offline

See ADR 0016: offline, the inbox queues a mark read for each loaded item, and sends the HTTP
request when the connection opens. The wait for the request does not stay after a reload.

### Inbox focus

When "Mark as read" (on the Unread tab) or "Archive" removes a row, the focus goes to the first
button of the next row, or of the row before, or to the selected tab. Harnessed has no query for
the focus, so `InboxHarness.focused()` reads the document of the browser driver.

### The Joinery toaster harness

`@ember-joinery/test-support` 1.1.0 is on npm with a `ToasterHarness`. It extends the Joinery
`Harness` class, not a Harnessed `ComponentHarness`, so `ToastBridgeHarness` does not extend it
(ADR 0016).

## Consequences

- `SyncClient` tab messages changed: `ack` has `op`. Tabs of an older version in the same
  origin ignore it.
- `LiveDoc.destroy()` gives the same promise on each call, because the service and the owner can
  both call it.

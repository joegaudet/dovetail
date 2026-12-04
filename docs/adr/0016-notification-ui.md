# 0016: The notification UI

Status: accepted (2026-12-03)

## Context

Milestone M4.5 builds `@dovetail-ts/notifications`: the inbox model, the toast bridge, the inbox
components and the activity feed (ADR 0009). The server sends each notification on the store
feed of the per-user room. ADR 0012 gives the HTTP endpoints for the pages and for "mark all as
read". Some details were not in the earlier ADRs. This ADR records them.

## Decisions

**A tracked model, fed by the store sink.** `NotificationInbox` is a plain class with
`@tracked` fields. It is not a WarpDrive model, so the addon does not need a schema in the
host. The host gives `inbox.sink(inner)` to its `SyncClient` as the sink. The sink keeps the
notification records and gives each op to `inner` too (for example `storeSink(store)`). The
inbox must be on the sink, because the server does not send the feed of a write back to its
sender. The optimistic change of "mark as read" reaches the UI only through the ledger and the
sink.

- The sink implements `peek` for notifications. The ledger reads the base of a record with it,
  so a rejected write rolls back to the record, not to nothing.
- A page of `GET /notifications` goes through `client.ledger.receive`, so a page rebases on the
  pending writes and does not overwrite them.
- A mark read or an archive sends the full notification with the changed time, because
  `parseMessage` checks each notification resource in full.
- The server does not feed a write back to the connection that sent it. `SyncClient` applies
  the ack of the write of another tab as a server op in the leader and in the other tabs
  (ADR 0020). So the inbox does not listen to the acks itself.

**The unread count.** The count is the unread items that are loaded, plus the unread items on
the server that are not loaded (`meta.unread` of the last page, minus the loaded unread items).
The server feeds each change to all the tabs of the user, also the changes of
`POST /notifications/read-all`, so all tabs show the same count. A feed change to a
notification that is older than the loaded pages is not added to the list. The inbox gets the
count from the server again.

**Mark all as read** uses the HTTP endpoint. It shows at once and rolls back when the request
fails. The protocol has no message for it. So offline (the connection is not online), the inbox
queues a mark read for each loaded unread item, and sends the request when the connection opens
again. The request covers the unread items that are not loaded. The wait for the request is in
memory: after a reload, only the queued mark reads stay. `inbox.retry()` sends the
request that failed last again (a page, the count or mark all as read).

**Arguments, not a service.** Each component takes the inbox (and the toast bridge the client)
as arguments. The addon does not depend on `@dovetail-ts/ember`, and it has no service to
configure.

**Component names.** The components are in `components/dovetail/`, and the addon re-exports
them to the app, so a classic template can use `<Dovetail::Inbox>`. A `.gts` file imports them
from `@dovetail-ts/notifications`.

**Toasts.** `bridgeToasts` takes the toast functions of the host (`toastsFor(owner)` of
Joinery). `<Dovetail::ToastBridge>` gives it the toasts of its owner. The toasts of the sync
events come from the changes of `SyncState`: `online`, new `errors` (a rollback) and new
`deadLetters` (also from another tab). One write gives one toast. `mute` takes notification
verbs and the sync events `offline`, `online`, `dead-letter` and `rollback`.

**Activity.** `ActivityEvent` of this package has the fields of the `ActivityEvent` of
`@dovetail-ts/tiptap` and of a notification, so the addon does not depend on Tiptap.
`ActivityLog` keeps the events of an `onActivity` callback. The feed groups the events of one
actor and one verb when the newest and the oldest event of the group are 5 minutes apart or
less. A scope keeps the events with that target, and the events with no target.

**Load on scroll.** An `IntersectionObserver` on the "Load older" button calls `onLoadOlder` when
the button becomes visible. The button is also there for the keyboard and for a list that does not fill
the view.

## Consequences

The host builds the inbox before the `SyncClient`, and calls `inbox.connect(client)` after it.
`@ember-joinery/test-support` 1.1.0 is on npm and has a `ToasterHarness`. That harness extends
the Joinery `Harness` class (sync getters on `@ember/test-helpers`), not a Harnessed
`ComponentHarness`. A Dovetail harness extends `DovetailHarness` and also runs on jsdom, so
`ToastBridgeHarness` does not extend it. It reads the Joinery `Toaster` by its roles. The
notification demo is in `test-app/app/stories/notifications/demo.ts` and runs on `inPageServer()` of
`@dovetail-ts/server/browser` (ADR 0020).

Changed by ADR 0025: the inbox holds the per-user room and reads only its feed, and `markRead` and
`archive` send only the fields that change.

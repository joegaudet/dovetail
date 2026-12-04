# 0022: The live demo of the marketing page

Status: proposed (2026-12-03)

The letter `s` (the site agent of M9) prevents a clash with the numbers of the other M9 agents.

## Context

Milestone M9 puts a live two-pane demo above the fold of the marketing page (decision 17).
Two users edit one note in one page, with no network. The `dovetail` service is a singleton,
and `inPageServer()` has one online switch for the whole page.

## Decisions

- **Two plain clients.** Each pane has its own `Connection`, `SyncClient`, `LiveDoc`,
  `NotificationInbox` and presence (`test-app/app/demo/model.ts`). The pane gives its state to
  the components as arguments (`@state`, `@queued`, `@status`). The demo does not use the
  `dovetail` service.
- **An online switch for each pane.** Each connection has its own `NetworkSignal`. The switch of
  `inPageServer()` closes all the transports of the page, so the demo does not use it.
- **A leader lock and no tab channel for each pane.** Each `SyncClient` has its own `lockName`
  and `channel: undefined`. With one lock, the queue of the second pane does not drain. With the
  default channel, the two clients act as two tabs.
- **A new IndexedDB name for each demo.** A second tab cannot open or delete the databases of
  the first tab. `destroy()` deletes them. A tab that closes before `destroy()` leaves them.
- **A presence room of its own (`note:1:people`).** The editor makes a presence on the
  awareness of the document for the carets. A second presence on the same awareness, or on the
  same room, writes over the fields of the first (ADR 0018). The avatars, the pointers and the
  typing indicator use the second room.
- **A comment is a store write.** `client.write('note:1', upsert comment)` uses the optimistic
  ledger and the offline queue, so the badge shows the queued count. The `handleWrite` hook of
  the server calls `notify()` for the other user, so the other pane shows a toast and an unread
  count.
- **The route makes the demo.** `routes/demo.ts` makes it in `model()` and stops it in
  `deactivate()`. A connection has tracked state, so a component must not make it in its render.
- **The components hide their screen reader text themselves.** The first version needed a
  `.sr-only` class from the host. Now `AvatarStack` and `DeadLetters` use an inline style, so the
  host needs no class. Only the demo route's own heading uses `.sr-only`, from
  `test-app/app/styles/app.css`.
- **`test-app/app/styles/app.css` exists.** `test-app/index.html` links
  `/@embroider/virtual/app.css`. Without the file, the demo build kept the link, and it gave a 404.

## Consequences

- The demo tests use the UI through `DemoPaneHarness`: the offline switch and the comment form.
  Each assertion uses a harness of `@dovetail-ts/test-support`.
- The marketing page loads the demo in an iframe (`demo/#/demo`). The page gives its `.dark`
  class to the frame, which has the same origin.

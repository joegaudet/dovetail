# 0018: The Ember addon: one service, shared room objects, and plain components

Status: proposed (2026-12-03)

## Context

Milestone M4 builds `@dovetail-ts/ember`: the services and the presence and status components on
the core client (ADR 0011, ADR 0015). The core has no framework code, and a room has one
awareness (ADR 0015). The components must use Joinery (ADR 0006).

## Decisions

### One service, configured by the host

- The `dovetail` service has one `Connection` and, when the host gives a `sink`, one
  `SyncClient`. The host calls `configure()` once. The options of the connection and of the sync
  client go through (`connection`, `sync`), so the tests and the host can set the network, the
  clock, the locks and the channel.
- The service copies the state of the connection and of the sync client into tracked fields:
  `connectionState`, `online`, `queued`, `deadLetters` and `errors`. `status` is the state that
  the components show: `online`, `connecting`, `reconnecting` or `offline`.
- When the service is destroyed, it stops the sync client, then the documents, and then closes
  the IndexedDB database that it opened. `SyncClient.stop()` waits for the queue reads
  (ADR 0020). A test waiter holds the test until the database is closed.
- `doc()` makes the `DocSession` at once, on an `IndexedDBDocStorage` that waits for the
  database. So an edit before the database opens is not lost.

### Room objects belong to an owner, and are shared

- `presence(owner, room)`, `doc(owner, room, engine)` and `subscribe(owner, room)` tie the life
  of a core object to an owner (a component) with `registerDestructor`. They are the
  "resources" of the addon. The addon does not depend on `ember-resources`.
- All owners of a room share one `PresenceRoom`, with a count of owners. Two presence rooms on
  one connection and one room would link the awareness two times, and the states would change
  back and forth.
- When a `doc()` of the room exists, `presence()` uses the awareness of its document
  (`PresenceRoom` with `awareness`). So for a room with a document, make the document first.
  `<Dovetail::Editor @room>` does this, and yields its presence.
- `<Dovetail::Presence @room as |presence|>` is the template form of `presence()`.

### The components take plain data

- The presence components (`AvatarStack`, `Typing`, `LiveCursors`) take `@presence`, a
  `PresenceSource`: a `state` and the optional calls `setPointer`, `activity` and `typing`. A
  `LivePresence` has this shape, and a story or a test can give a plain object, or the presence
  of a second connection.
- The status components (`ConnectionBadge`, `SyncStatus`, `DeadLetters`) read the service, and
  each value can come from an argument in its place.
- `LiveCursors` sends the pointer as a fraction (0 to 1) of the size of the box, so clients
  with boxes of other sizes show it at the same place.
- Joinery has no green or amber token. The status dots use `--dovetail-online` and
  `--dovetail-away`, with a default color.

### The editor

- `<Dovetail::Editor>` uses `@tiptap/core`, `StarterKit` (without its undo) and
  `createDovetail` with `yjsBinding`. `@ember-joinery/tiptap` is not installed, so the editor
  does not use it.
- The editor has its own entry, `@dovetail-ts/ember/editor`, so an app that imports the main
  entry does not load Tiptap and Yjs. The classic `<Dovetail::Editor>` name still loads it.
- The editor sets `data-carets` to the names of the peers with a caret (the `cursor` field of
  the awareness), so the harness can read them. The caret CSS is in the addon
  (`styles/editor.css`).

### Tests

- The render tests run the real server core on the in-page `FakeHub`. They import it from
  `@dovetail-ts/server/browser`, which has no Node HTTP code. The stories use `inPageServer()` of
  the same entry, because app code cannot import the test support (ADR 0020).
- The tests turn on `retryAssertions` of Harnessed, because the messages arrive after the
  render.

## Consequences

- The milestone M9 demo can use `inPageServer()` of `@dovetail-ts/server/browser`. `test-app` and
  `docs-app` have `@dovetail-ts/server` as a dev dependency.
- A presence that starts before the document of its room links the awareness two times. The
  order rule above prevents it.

Changed by ADR 0025: the components use only a hex color (`safeColor`) and only an `https:` avatar
URL (`@allowAvatarUrl`).

Added to by ADR 0026: `<Dovetail::Editor>` takes `@extensions` after its fixed extensions, and
yields its Tiptap `editor`.

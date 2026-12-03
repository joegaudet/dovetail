# 0021: Polish: the Rails join race, room holders, the session end and real WarpDrive tests

Status: accepted (2026-12-03)

## Context

After M8, four items stayed open. The Rails conformance cases failed in about 1 run of 7. The
inspector did not show the holders of a room. The server had no hook for the end of a session,
so the Lattice bridge could not close its Lattice connections (ADR 0019). The tests of
`storeSink` and of the Millwork codec used a fake store, because a real WarpDrive `Store` did not
load in Vitest.

## Decisions

### The ack of a join goes out when the stream is live

The cause of the Rails flake was a race. `Dovetail::Channel` called `stream_from`, and then the
server sent the `ack` of the join at once. `stream_from` subscribes later, on the ActionCable
event loop. The async adapter adds the subscriber in one more task of the event loop. Thus a
member could get the `ack`, and a broadcast of another member could come before the
subscription. That broadcast did not reach the member, and the case stopped after 5 s. The
cases where a second member joins and the first member sends at once failed most
(`awareness-relay`). The Redis adapter has the same race (the README of `dovetail-rails` told of
it).

- A fanout `join(session, room) { ... }` takes a block. The server sends the `ack` and the feed
  replay in the block. `LocalFanout` calls the block at once.
- `CableFanout` gives the block to the channel. The channel does what `stream_from` does
  (`worker_pool_stream_handler`, `streams`, `pubsub.subscribe`), but it calls the block in the
  success callback of the subscription, on the worker pool. `stop_stream_from` and
  `stop_all_streams` work as before.
- The cursor of the `ack` is read in the block, after the subscription. So a feed is in the
  replay or in the stream, never in neither.
- A longer timeout is not a fix, so the conformance timeout stays at 5 s.

Proof: with a delay of 50 ms (and of 500 ms) in `AsyncSubscriberMap#add_subscriber`, the old
code failed 9 cases in each of 3 runs, and the new code failed none in 8 runs. Without the delay,
the new code passed 20 runs on an idle machine and 15 runs during a loop of `pnpm build`.
`spec/dovetail/rails/channel_spec.rb` holds the success callback of the subscription, and checks
that the `ack` waits for it.

### `Connection.holders(room)`

`holders(room)` gives the number of `retain` calls of a room that are not released.
`onHoldersChange(listener)` runs after each change, because a second hold sends no message. The
inspector model follows it in a microtask, because a component can take a hold in a render that
already read the model. The panel shows `note:1 @ c3 (2 holders)`.
`InspectorHarness.holders()` gives the counts. The model also reads again on each join, because
the connection sets the cursor of a join after the `ack` listeners.

### The end of a session

`createDovetailServer({ onSessionEnd })` gets `{ id, user, rooms }` once, when a connection
closes. The hook runs after the frames of the session that are still in work, so no write of
the session comes after it. An exception of the hook goes to `onError`. The Ruby server takes `on_session_end:` with
the same data, and `Dovetail::Rails.configure` has `config.on_session_end`.

`latticeServerBridge` gives `onSessionEnd`. It closes the Lattice connection of each client room
of the session, as the Lattice socket server closes a connection when its socket closes. The
bridge keeps the last session that wrote to each client room. It does not close a connection
that a newer session uses, because a reconnect can write before the end of the old session
arrives. After a reconnect, the client joins the new Lattice connection again with its seq.

### Real WarpDrive stores in Vitest

The maintainer allowed a change of the root `vitest.config.ts` for this item.

- The WarpDrive build calls `setConfig` of `@warp-drive/core/build-config` in the macros config.
  Without it, the macros have no `WarpDrive` config, and the build stops with "Cannot read
  properties of undefined (reading 'env')".
- The macros Babel plugin runs on `@warp-drive/*`, and Vitest inlines `@warp-drive/*` and
  `@millwork-ts/warp-drive`, so Vite (not Node) loads them.
- `@ember/debug` resolves to the ember-source build, as `@glimmer/tracking` does.
- The tests give no-op signal hooks (`setupSignals`), as the Millwork tests do.

`packages/warp-drive/tests/real-store.test.ts` and
`packages/integrations/tests/millwork-store.test.ts` use a real `useRecommendedStore` with the
JSON:API cache. The Millwork test uses the Transformations of `@millwork-ts/warp-drive`.
`@warp-drive/json-api` (warp-drive) and `@warp-drive/core`, `@warp-drive/json-api` and
`@millwork-ts/warp-drive` (integrations) are new dev dependencies.

## Consequences

- A custom Ruby fanout must call the block of `join`, or the client gets no `ack`.
- The channel uses three private methods of `ActionCable::Channel::Streams`
  (`worker_pool_stream_handler`, `streams` and `pubsub`). This item checked them only in
  ActionCable 8.1.4. Another Rails version can change them, and the channel spec then fails.
- The test app build of a real WarpDrive store (the "env" error of M8) has the same cause. This
  item did not change `test-app/babel.config.mjs`, because the Vitest tests cover the store.

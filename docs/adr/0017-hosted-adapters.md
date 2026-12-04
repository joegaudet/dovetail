# 0017: The hosted adapters

Status: proposed (2026-12-03)

## Context

Milestone M7 builds the adapters for the hosted providers: Hocuspocus, Liveblocks, PartyKit,
Supabase Realtime and Neon. ADR 0003 gives the three adapter kinds. ADR 0002 says that a
provider that supports Yjs only refuses other engines. Some details were not in them. This ADR
records them.

## Decisions

### The kinds

Each package exports `kinds`, a constant list of `AdapterKind` (`'StoreFeed'`, `'DocSync'`,
`'Presence'`). Each package has its own copy of the one-line `AdapterKind` type, because the
adapters do not import each other. The type can move to `@dovetail-ts/protocol` later.

| Adapter    | `StoreFeed` | `DocSync` | `Presence` |
| ---------- | ----------- | --------- | ---------- |
| Hocuspocus | No          | Yes       | Yes        |
| Liveblocks | Yes         | Yes       | Yes        |
| PartyKit   | Yes         | Yes       | Yes        |
| Supabase   | Yes         | No        | Yes        |
| Neon       | No (1.1)    | No        | No         |

### Yjs only

Hocuspocus, `@liveblocks/yjs` and y-partykit support Yjs only. Each of these adapters checks the
handle first: the engine name is `yjs`, and the handle has a `Y.Doc` and a y-protocols
awareness (a `YjsDocHandle`). Another engine gives an `EngineError` with the names of the
adapter and of the engine. `@dovetail-ts/crdt-yjs` is only a type import and a dev dependency.

### Doc sync and presence on the Yjs awareness

The Hocuspocus and y-partykit providers get the `Y.Doc` and the y-protocols awareness of the
handle. Presence thus needs no bridge, and the Tiptap carets work.
`HocuspocusProvider.destroy` destroys its awareness, and the handle owns that awareness. So the
adapter gives the provider a proxy of the awareness whose `destroy` does nothing. The provider
still removes the local state, so the peers see that the client left. Limit: the provider keeps two
listeners on the awareness after `destroy`, so each provider stays in memory while the handle
lives.

### Liveblocks

- `@liveblocks/yjs` keeps its own awareness in the presence field `__yjs`. Dovetail presence
  uses another field (`dovetail` by default) and works with each engine. The id of a remote
  client is its connection id. The adapter reads `getOthers()` when it starts, because the
  `others` event comes only at a change.
- The store feed uses broadcast events, not Liveblocks Storage. The event body is a Dovetail
  `feed` message. Each client of a room can broadcast, so the adapter accepts only the events
  of the REST API (connection id -1). Each event goes through `parseMessage`. A broadcast does
  not stay, so a client loads the records over HTTP when it enters the room.
- The unit tests use a fake room with the parts of a `Room` that the adapter uses
  (`LiveblocksRoom`). A compile-time check makes sure that a real `Room` has these parts. The
  doc sync has no unit test with messages: `LiveblocksYjsProvider` uses `room[kInternal]`, and
  `@liveblocks/client` does not export `kInternal`. The live test covers it.

### PartyKit

- Doc sync and presence go through y-partykit.
- The store feed goes through a party that runs the Dovetail server core.
  `PartySocketTransport` is a `ClientTransport` over `partysocket`. It makes one attempt only
  (`maxRetries: 1`, `shouldReconnectOnClose: () => false`), because the `Connection` of core
  makes a new transport for each attempt (ADR 0011).
- The package has no PartyServer helper. A helper needs `@dovetail-ts/server` and
  `partyserver` as dependencies. A PartyServer connection is a `TextSink`, so the README shows
  the party with `TextSocket`.

### Supabase

- The store feed listens to `postgres_changes` of each table on one channel. An insert or an
  update upserts the resource of the row. A delete removes the record.
- A `TableMapper` gives the `type` (default: the table name), the `id` (default:
  `String(row.id)`) and the other members of the resource (default: each column but `id` in
  `attributes`). Without `REPLICA IDENTITY FULL`, the `old` row of a delete has only the
  primary key. So the id of a delete uses the same `id` function on the primary key only.
- Each op goes through `parseMessage` before the sink.
- Presence uses the client id of the awareness as the presence key of the channel. A key can
  have one meta for each tab. The adapter uses the last one, without `presence_ref`.
- Writes stay with the host: the Supabase client writes over PostgREST, and the feed brings the
  change back.

### The store sink

The store feeds take a structural `StoreSink` (`apply(op: StoreOp)`). The `StoreSink` of
`@dovetail-ts/core` fits it, so the adapters do not depend on core. With the optimistic ledger,
the host gives `{ apply: op => ledger.receive(op) }`, so a feed op does not overwrite a pending
local change (ADR 0011). The type can move to `@dovetail-ts/protocol` later.

### Neon waits for 1.1

Neon Realtime exists, but it is not stable:

- "Realtime is in beta", and the transport protocol is not stable yet
  (<https://neon.com/docs/realtime/overview>, last updated 2026-11-30).
- The client is `@neon/realtime`, version 0.1
  (<https://neon.com/docs/realtime/sdks/typescript/client>, last updated 2026-11-18). Its
  `subscribe` gives live query snapshots and changes (`upsert`, `remove`, `move`), not
  Postgres row events.

The plan says that the Neon adapter waits for 1.1 when Neon has no stable client API at M7.
So `@dovetail-ts/neon` exports `kinds = []`, and its README says that it waits. In 1.1, it
will use the `TableMapper` shape of Supabase on the rows of a live query.

### Live tests

Each adapter has a live test that runs only when an env key is set: `HOCUSPOCUS_URL`,
`LIVEBLOCKS_PUBLIC_KEY`, `PARTYKIT_HOST`, and `SUPABASE_URL` with `SUPABASE_ANON_KEY`. The test
file puts the live `describe` in a plain `if`, so the default gate does not collect it. It is
not a skipped test, and the gate shows no skipped count.

## Consequences

- `@dovetail-ts/crdt-yjs` and `@dovetail-ts/crdt-loro` are dev dependencies of the three Yjs
  adapters, for their tests. `@dovetail-ts/crdt` and `@dovetail-ts/crdt-yjs` are dev
  dependencies of the Supabase adapter, for its presence tests. The lockfile changed for them.
- The `DocSession` and `PresenceRoom` of core do not exist yet. When they come, a host can put
  these adapters behind them. The adapters use only `DocHandle`, `DocAwareness` and the
  structural `StoreSink`.

## Changed at the 1.0 release (2026-12-03)

`@dovetail-ts/neon` is a private package in 1.0, so npm does not get an empty adapter. It goes to
npm in 1.1, with the store feed.

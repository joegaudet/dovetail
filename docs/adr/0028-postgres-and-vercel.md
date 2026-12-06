# 0028: Run on Postgres and on Vercel

Status: proposed (2026-12-06)

## Context

ADR 0027 adds a bus between the servers of one app. But the app must give the bus, a
`DocPersistence` and a `NotificationStore`, and Dovetail has only memory versions of them. Each
app that runs more than one server must write them. The live knowledge base app (Lumberyard)
wrote a bus on Postgres.

The maintainer wants Dovetail to run in two modes:

- One or more Node processes with Postgres.
- A Vercel Function with Fluid compute. Vercel starts and stops the instances. A WebSocket stays
  on one instance, and closes at `maxDuration` (800 s or less). Each HTTP request can go to a
  different instance.

Three problems stop a Vercel deploy:

1. Dovetail has no Postgres stores and no Postgres bus.
2. A `POST /sse` must go to the server of its stream. On Vercel, it goes to any instance and gets 404.
3. A Vercel Function exports a Node HTTP server. `listen` gives the server only after it listens
   on a port.

## Decisions

- A new entry, `@dovetail-ts/server/postgres`, has `PostgresDocPersistence`,
  `PostgresNotificationStore` and `PostgresServerBus`. `migrate(db)` makes the tables, and
  `POSTGRES_SCHEMA` is their SQL, for a host with its own migrations. An advisory lock keeps two
  calls of `migrate` apart.
- The entry has no runtime dependency. It takes a `PgQueryable` (a `pg.Pool`, a `Pool` of
  `@neondatabase/serverless`, or PGlite) and a `PgListener` (PGlite, or `pgListener(connect)`).
  A host can give its own `PgListener`.
- `pgListener(connect)` opens one client of its own at the first LISTEN. When the connection
  drops, it connects again after `retryMs` (1 s) and sends each LISTEN again. It ends the client
  at the last UNLISTEN.
- The tests use PGlite (Postgres in WebAssembly) in the test process. It is a new dev dependency
  of the server package, so it needs the agreement of the maintainer.
- The doc store keeps the size of each document in a row of `dovetail_docs`. One statement
  changes the size and adds the update. The lock of the row keeps two appends to one document
  apart, so `maxDocBytes` holds also for appends on different instances.
- The notification store keeps each notification as JSON in one row. The column `seq` gives the
  order of the pages.
- The bus sends each message with NOTIFY on one channel (`dovetail`). A message over 7000 bytes
  goes into the table `dovetail_bus`, and the NOTIFY has its id. Each such insert deletes the
  rows that are older than one hour. The bus sends the messages of one server one at a time. It
  gives the messages that come one at a time, so a message from the table keeps its place.
- A new bus message type, `frame`, carries a frame of a `POST /sse`. With a bus, each POST sends
  its frame on the bus, and the server that has the stream gives it to the session. A POST on the
  server of the stream also goes on the bus. Thus a frame cannot go before an earlier frame of
  the client that is on the bus.
- `ServerBus` gets one more rule: a message must come before each message that a server sends
  after the `publish` of the first message resolves. The client of a stream sends its next POST
  only after the 202 of the POST before, so the frames keep their order. Postgres NOTIFY (one
  order of the commits) and Redis pub/sub do this.
- The bus carries the SHA-256 of the `Authorization` header of the POST, not the header. The
  server of the stream compares it with the digest of the header of the stream. When they are
  different, it ends the stream, and the client connects again. Without a bus, the POST gets 403
  as before.
- With a bus, the POST gets 202 when the bus has the frame, and 503 when the bus fails. A server
  cannot know if another server has the stream, so an unknown stream also gets 202.
- The routes listen to the bus only while they have an open stream.
- `nodeServer(server, { path })` gives the Node HTTP server of the routes, with the WebSocket
  upgrade, before it listens. A Vercel Function exports it. `listen` uses it.
- The cursors stay as ADR 0027 tells. A client that connects again to another instance gets
  `reset: true`, and loads its rooms again.

## Alternatives

- **A new package `@dovetail-ts/postgres`.** A new package must go in the root `tsconfig.json`,
  which is a shared file. An entry of the server package changes no shared file, and gives the
  same API.
- **`pg` as a dependency.** Each host then gets `pg`, also a host on Neon or on PGlite. A
  structural type lets the host give its own pool.
- **Tests on a Postgres service in CI.** The workflows are shared files. PGlite runs in the test
  process, on each machine.
- **A POST on the server of the stream goes to the stream at once.** This is faster, but the
  frame can go before an earlier frame that is still on the bus. The test of the order fails with
  this change.
- **The token on the bus.** The digest is sufficient to compare. The bus table then keeps no
  token.
- **A shared feed log in Postgres** (a sequence for each room, in a table). A join on each
  instance can then replay, and all servers have one order of the ops. But `publish` and `remove`
  must wait for Postgres, so they cannot give the cursor at once. This changes the API of 1.0. It
  is the next step for an app with frequent reconnects, as on Vercel. A later ADR can add it in a
  major version.
- **WebSocket only, or SSE only on Vercel.** WebSocket on Vercel Functions is a beta. SSE is the
  fallback for a client behind a proxy that stops WebSockets. Both work with the bus.

## Consequences

- An app on more than one Node process, or on Vercel, needs no code of its own for the stores
  and the bus.
- With a bus, each SSE frame costs one NOTIFY, also on one server. Without a bus, an SSE frame
  costs the same as before.
- A NOTIFY with no listener is lost. While the LISTEN connection of a server is down, its members
  do not get the changes of the other servers.
- On Neon, the LISTEN needs the direct URL, not the pooled URL. The queries can use the pooler.
- A Vercel WebSocket closes at `maxDuration`. The client connects again, gets `reset: true`, and
  loads its rooms.
- The updates of each document stay until the host deletes them, as in the memory store.
- Two servers can still apply the ops of two servers in a different order (ADR 0027).

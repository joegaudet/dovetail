# 0029: Compact the updates of a document

Status: proposed (2026-12-06)

## Context

ADR 0028 keeps the updates of each document until the host deletes them. A busy document gets
more rows each day, and a sync loads all of them. The storage section of the Kiln
tracker PRD tells that the Kiln server merges the updates of each document into one snapshot
each day, through `DocPersistence`.

A host cannot do this safely on its own:

- When the host deletes rows, the size in `dovetail_docs` stays. The document then hits
  `maxDocBytes` with no data in it.
- A daily job on Vercel can run on two instances at one time. An append on another instance can
  also come between the load and the write of the merged update. A replace of "the first N
  updates" can then delete an update.
- `PgQueryable` has only `query`, so the store cannot use a transaction of more than one
  statement.

## Decisions

- `DocPersistence` gets an optional method, `compact(room, doc, merge)`. `merge` takes the bytes
  of the updates and gives one update, as the `mergeUpdates` option of the server (for Yjs,
  `Y.mergeUpdates`). The method gives true when it changed the document.
- The method is optional, so a store of a host that does not have it still works. This is a
  minor change.
- `MemoryDocPersistence` and `PostgresDocPersistence` have it, and the shared store cases test
  both.
- `PostgresDocPersistence.compact` loads the updates and their ids, merges them in the process,
  and writes in one statement. The statement locks the loaded rows. It changes them only when
  each loaded row is still there. It puts the merged update in the row of the last loaded id, and
  deletes the other loaded rows. It takes the lengths of those rows from the size, and adds the
  length of the merged update.
- An append during the compaction has a row that is not in the loaded ids, so it stays. Of two
  compactions at one time, the second finds a loaded row gone and changes nothing.
- No schema change. The tables of ADR 0028 stay as they are.
- The server does not call `compact`. The host runs it from a job, at the time it selects.

## Alternatives

- **A delete in the host, with no store method.** The size stays, so `maxDocBytes` stops a
  document too early.
- **A snapshot table next to the updates.** It is a schema change for each host, and `load` then
  reads two tables. The merged update in the row of the last id keeps one table and one order.
- **A transaction of more than one statement.** `PgQueryable` does not have one, and a pooler in
  transaction mode needs each transaction in one call.
- **The server compacts at each sync.** A sync then writes, and two syncs of one document race
  more often than a daily job.

## Consequences

- A host on Postgres can keep its documents small with one call for each row of
  `dovetail_docs`.
- A compaction that loses a race gives false. The next run compacts the document.
- An append that got its id before the last loaded id, and committed after the load, stays before
  the merged update. A CRDT update gives the same result in each order, so the document is
  correct.

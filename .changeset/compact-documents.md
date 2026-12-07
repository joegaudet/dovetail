---
'@dovetail-ts/server': minor
---

`DocPersistence` gets an optional `compact(room, doc, merge)` (ADR 0029). `MemoryDocPersistence`
and `PostgresDocPersistence` merge the updates of a document into one, and free their size. On
Postgres, an append during the compaction stays, and of two compactions at one time, only one
changes the document. `MemoryNotificationStore.list` now gives the next page when the `before`
notification left the filter, as the Postgres store does. For a `limit` that is not a finite
number, it now gives a page of 20, as the Postgres store does.

The Ruby `Dovetail::MemoryNotificationStore` gets the same cursor rule. The Rails record store
had it already, and has a spec for it now.

---
'@dovetail-ts/server': minor
'@dovetail-ts/crdt': minor
'@dovetail-ts/core': minor
'@dovetail-ts/ember': minor
---

Server writes, a local cache and a tracked map (Kiln Tracker WI-27).

- `@dovetail-ts/server`: `changeDoc(room, doc, engine, change)` and `writeDoc(room, doc, update)`
  change a document with the `server` origin. The server stores the update and relays it to the
  room and to the other servers.
- `@dovetail-ts/crdt`: the `DocCache` interface and `MemoryDocCache`.
- `@dovetail-ts/core`: `IndexedDBDocCache` and `openDocCacheDB`, in a database of its own
  (`dovetail-cache`). The database `dovetail` does not change. A `DocSession` with a `cache`
  applies the last snapshot before the sync.
- `@dovetail-ts/ember`: `TrackedSharedMap`, and the `docCache` option of the service.

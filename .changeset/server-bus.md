---
'@dovetail-ts/server': minor
'@dovetail-ts/skills': patch
---

The Node server takes a `bus` option, so an app can run more than one server process (ADR 0027). A `ServerBus` has `publish(message)` and `subscribe(listener)`, for example on Redis pub/sub or Postgres LISTEN/NOTIFY. It carries the feed ops, the doc updates and the awareness states of each room to the other servers. Give the same `docs` and `notifications` stores to each server. With a bus, each cursor has the id of the server (`c<seq>.<id>`), so a join with the cursor of another server gets `reset: true` and the client loads the room again. Without a bus, nothing changes. `MemoryServerBus` connects two servers in one test. The `dovetail-server` skill shows the option.

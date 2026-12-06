---
'@dovetail-ts/server': minor
'@dovetail-ts/skills': patch
---

The new entry `@dovetail-ts/server/postgres` has the stores and the bus on Postgres (ADR 0028): `PostgresDocPersistence`, `PostgresNotificationStore`, `PostgresServerBus` on LISTEN/NOTIFY (a large message goes through a table), `migrate(db)` and `POSTGRES_SCHEMA`. It has no runtime dependency: give it a `pg.Pool`, a `Pool` of `@neondatabase/serverless`, or PGlite. `pgListener(connect)` keeps a LISTEN on a client of its own, and connects again after a drop. The `dovetail-server` skill shows the setup.

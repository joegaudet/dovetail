---
'@dovetail-ts/conformance': major
'@dovetail-ts/core': major
'@dovetail-ts/crdt-automerge': major
'@dovetail-ts/crdt-loro': major
'@dovetail-ts/crdt-yjs': major
'@dovetail-ts/crdt': major
'@dovetail-ts/ember': major
'@dovetail-ts/hocuspocus': major
'@dovetail-ts/inspector': major
'@dovetail-ts/integrations': major
'@dovetail-ts/liveblocks': major
'@dovetail-ts/notifications': major
'@dovetail-ts/partykit': major
'@dovetail-ts/protocol': major
'@dovetail-ts/server': major
'@dovetail-ts/skills': major
'@dovetail-ts/supabase': major
'@dovetail-ts/test-support': major
'@dovetail-ts/tiptap': major
'@dovetail-ts/transport-cable': major
'@dovetail-ts/transport-sse': major
'@dovetail-ts/transport-ws': major
'@dovetail-ts/warp-drive': major
---

First release of Dovetail: real-time and offline sync for Ember.

- `@dovetail-ts/core`: the connection life cycle, live store subscriptions, the optimistic ledger with rebase and rollback, the offline write queue in IndexedDB with a leader tab and dead letters, `DocSession` and `PresenceRoom`.
- `@dovetail-ts/warp-drive`: the store feed into WarpDrive.
- `@dovetail-ts/crdt`, `crdt-yjs`, `crdt-loro` and `crdt-automerge`: one `DocEngine` interface with three engines.
- `@dovetail-ts/tiptap`: co-editing in Tiptap 3 with carets, per-user undo, versions and comment threads.
- `@dovetail-ts/ember`, `notifications` and `inspector`: presence and status components, the inbox, toasts and activity feeds, and a dev panel.
- `@dovetail-ts/server`, the transports (`transport-ws`, `transport-sse`, `transport-cable`) and `conformance`: a Node server and one wire protocol that the Rails gems also pass.
- Adapters for Hocuspocus, Liveblocks, PartyKit and Supabase, and integrations for Switchyard, Millwork, Benchdog and Lattice. The Neon adapter is not in 1.0: it waits for a stable Neon Realtime client (1.1).

---
'@dovetail-ts/crdt-automerge': patch
---

After a merged update, the Automerge document loads its saved bytes again. With Automerge 3.5.0,
some merges of concurrent writes to one map key kept an old value in memory, so two peers with
the same changes showed different values. The load costs time in proportion to the size of the
document for each merged update.

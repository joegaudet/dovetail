---
'@dovetail-ts/integrations': minor
'@dovetail-ts/ember': minor
---

A Lattice data source on a shared map (Kiln Tracker WI-28).

- `@dovetail-ts/integrations/lattice`: `mapSource(map, { rowOf, valueOf, compare, origin })`
  gives the entries of a shared map to a Lattice grid, list, board or timeline. Each change of
  the map goes to the subscribers as a transaction. `mutate` and `update` write each edit back
  into the map. `boardMove(source, { lane, rank })` is the `@onMove` of a `LatticeBoard`.
- `@dovetail-ts/ember`: `TrackedSharedMap.onChange`, so a tracked map is a shared map for
  `mapSource`.

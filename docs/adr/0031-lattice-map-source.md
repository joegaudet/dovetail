# 0031: A Lattice data source on a shared map

Status: proposed (2026-12-07)

## Context

The Kiln tracker keeps the issues of a team in one shared map of a Dovetail document (ADR 0030).
The board, the table and the story stick of Kiln show these issues with Lattice (WI-28 of the
Kiln tracker PRD). `liveRows` gives the store feed of a room to a grid, but it does not read a
document, and it does not write an edit back.

## Decisions

- `mapSource(map, options)` of `@dovetail-ts/integrations/lattice` is a Lattice `DataSource` on
  the entries of a shared map. The key of an entry is the row id.
- `rowOf(id, value)` makes a row, or gives undefined for a value that is not a row. A value from a
  peer is not trusted. A value that is not valid removes the row from each subscriber.
- `rows()` gives all the rows in order, for the `@items` of a board, a list or a timeline. The
  order is `compare`, then the id, so each peer has the same order. Over a `TrackedSharedMap`, a
  template that reads `rows()` renders again at each change.
- `getRows` gives all the rows, or the rows of an offset range. The capabilities are `count`,
  `transactions` and `push`. The row model sorts, filters and groups on the client.
- `mutate` and `update` write each edit into the map with the `origin` of the source, so an undo
  scope can track the edits of the person. An update merges its changes into the value of the
  map at the time of the write. An add of an id that exists is an error.
- `boardMove(source, { lane, rank })` is the `@onMove` of a `LatticeBoard`. It writes the new lane
  and a number rank between the two cards at the drop place. When the write fails, the promise
  rejects, and the board returns the card to its old place.
- `TrackedSharedMap` gets `onChange`, so it fits the map type of `mapSource`.
- The entry types the map and the Lattice types with local interfaces, as for the other parts of
  the entry. The package gets no new dependency.

## Alternatives

- **One map key for each field of a row.** Two edits of two fields of one row then both stay. But
  a row is no longer one value, a remove must delete each field, and a peer can see a half row.
  The tracker document schema (Kiln WI-11) can choose a nested map for each issue later.
- **A string rank (a fractional index).** It does not run out, but it is more code. A number
  rank halves the gap, so after about 50 moves to one place, the gap is too small.
- **A sort and a filter in the source.** The row model of Lattice already does them on the
  client, and a team document is small (NFR-4 of the Kiln tracker: 10 KB).

## Consequences

- Each row is one value, and the last write wins. Two people who change two fields of one row at
  the same time keep only one of the two changes.
- A cursor range gets all the rows.
- The timeline of Lattice (ember-lattice PR #21) has no edit callback yet. An edit of a bar is a
  call to `update` with the new `start` and `end`.

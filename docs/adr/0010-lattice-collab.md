# 0010: Dovetail and the Lattice collab layer

Status: accepted (2026-12-03)

## Context

Lattice has its own collab layer: `@ember-lattice/collab` (an op log with server order,
rebase, presence, cursors and soft locks) and `@ember-lattice/server` (`createDocServer`).
It is a server-ordered op log for sheets, not a CRDT. Lattice is not on npm yet.

## Decision

Dovetail does not replace the Lattice op log. A sheet needs formula recalculation on the
server, and a server-ordered log fits that better than a CRDT. The Lattice integration
(plan M8) gives three things:

- Live rows: the Dovetail store feed pushes JSON:API documents into the WarpDrive store that
  `@ember-lattice/data-warp-drive` reads.
- Presence on cells: Dovetail `Presence` state shows on the cells that other users edit.
- A transport bridge: Lattice collab messages can travel in a Dovetail room, so a host has
  one connection, one auth hook and one offline state.

All Lattice code is an optional peer dependency behind the subpath export
`@dovetail-ts/integrations/lattice`, so Dovetail installs before Lattice ships.

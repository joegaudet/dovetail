/**
 * The part of the Lattice collab client that the Lattice binding uses (ADR 0010).
 * `@ember-lattice/*` is not on npm yet, so the binding types against this local interface and
 * not against the Lattice package. A Lattice collab client fits it structurally.
 */
export interface LatticeCollabLike {
  /** Sends one Lattice collab message. */
  send(message: unknown): void
  /** Calls `listener` for each Lattice collab message. Returns a function that stops it. */
  subscribe(listener: (message: unknown) => void): () => void
}

/** The name of this entry point. The Lattice binding comes in a later milestone. */
export const ENTRY = '@dovetail-ts/integrations/lattice'

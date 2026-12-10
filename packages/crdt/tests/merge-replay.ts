// A replay of one run of a records convergence test, with only SharedMap calls and syncs. With
// Automerge 3.5.0 and no load after a merged update, the peers do not converge on this replay.
//
// The source is the test "converge after random moves, edits and deletes (NFR-1)" of the records
// block of the engine suite on the branch feat/joe/dovetail-2-plans (commit "Records, a string
// rank and the tree read rule"): run 71, seed 72, 5 peers. Without the reload, that run failed
// on Automerge in 5 of 5 tries. The records code wrote these calls, but the replay needs only the
// map.

/** One step of the replay. A peer is an index in the list of peers. */
export type ReplayStep =
  | readonly ['set', peer: number, key: string, value: { [field: string]: string | number | null }]
  | readonly ['delete', peer: number, key: string]
  | readonly ['sync', from: number, to: number]

/** The name of the map of the replay. */
export const REPLAY_MAP = 'records:test'

/** The steps of peer 0 before the other peers load its snapshot. */
export const REPLAY_START: readonly ReplayStep[] = [
  ['set', 0, 'n0', { id: 'n0', rank: 'V', parent: null }],
  ['set', 0, 'n1', { id: 'n1', rank: 'l', parent: null }],
  ['set', 0, 'n2', { id: 'n2', rank: 't', parent: null }],
]

/** The number of peers, peer 0 included. */
export const REPLAY_PEERS = 5

/** The steps after the other peers load the snapshot of peer 0. Then the test syncs each pair. */
export const REPLAY: readonly ReplayStep[] = [
  ['set', 1, 'n71-0', { id: 'n71-0', rank: 'd', parent: null }],
  ['sync', 1, 0],
  ['set', 1, 'n71-0', { id: 'n71-0', parent: null, rank: 'd', step: 1 }],
  ['set', 1, 'n0', { id: 'n0', parent: null, rank: 'x' }],
  ['sync', 1, 2],
  ['set', 2, 'n2', { id: 'n2', parent: null, rank: 't', step: 3 }],
  ['set', 0, 'n0', { id: 'n0', parent: 'n2', rank: 'V' }],
  ['set', 0, 'n71-0', { id: 'n71-0', parent: null, rank: 'd', step: 5 }],
  ['set', 1, 'n71-6', { id: 'n71-6', rank: 'v', parent: null }],
  ['delete', 1, 'n0'],
  ['set', 3, 'n2', { id: 'n2', parent: null, rank: 'd' }],
  ['delete', 1, 'n71-0'],
  ['set', 3, 'n2', { id: 'n2', parent: null, rank: 'd' }],
  ['set', 3, 'n71-11', { id: 'n71-11', rank: 'h', parent: null }],
  ['sync', 3, 1],
  ['set', 4, 'n2', { id: 'n2', parent: null, rank: 't' }],
  ['set', 1, 'n71-13', { id: 'n71-13', rank: 'q', parent: null }],
  ['delete', 4, 'n0'],
  ['set', 3, 'n2', { id: 'n2', parent: null, rank: 'd', step: 15 }],
  ['set', 0, 'n71-0', { id: 'n71-0', parent: null, rank: 'd', step: 16 }],
  ['sync', 0, 1],
  ['set', 4, 'n71-17', { id: 'n71-17', rank: 'p', parent: null }],
  ['set', 1, 'n71-11', { id: 'n71-11', parent: 'n0', rank: 'V' }],
  ['set', 3, 'n71-6', { id: 'n71-6', parent: null, rank: 'f' }],
]

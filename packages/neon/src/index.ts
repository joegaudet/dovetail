// The Neon adapter. Neon Realtime is in beta, and Neon says that its transport protocol is not
// stable yet (ADR 0017). This package thus supports no kind in 1.0. The store feed comes in 1.1.

/** The name of this package. */
export const PACKAGE_NAME = '@dovetail-ts/neon'

/** A kind of adapter (ADR 0003). */
export type AdapterKind = 'StoreFeed' | 'DocSync' | 'Presence'

/** The kinds that this adapter supports: none yet. */
export const kinds = [] as const satisfies readonly AdapterKind[]

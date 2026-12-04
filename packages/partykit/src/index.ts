// The PartyKit and PartyServer adapter (ADR 0003, ADR 0017). Doc sync and presence go through
// y-partykit, with the Yjs document and the awareness of the handle. The store feed goes
// through a party that speaks the Dovetail protocol: `PartySocketTransport` is a `Transport`
// for the `Connection` of `@dovetail-ts/core`.
import YPartyKitProvider from 'y-partykit/provider'
import type { DocHandle } from '@dovetail-ts/crdt'
import { requireYjs } from './yjs'

export { EngineError } from './engine-error'
export { PartySocketTransport } from './transport'
export type { PartySocketTransportOptions } from './transport'

/** The name of this package. */
export const PACKAGE_NAME = '@dovetail-ts/partykit'

/** A kind of adapter (ADR 0003). */
export type AdapterKind = 'StoreFeed' | 'DocSync' | 'Presence'

/** The kinds that this adapter supports. */
export const kinds = ['StoreFeed', 'DocSync', 'Presence'] as const satisfies readonly AdapterKind[]

type ProviderOptions = NonNullable<ConstructorParameters<typeof YPartyKitProvider>[3]>

/** The options of `YPartyKitProvider`, without `awareness`, and its host and room. */
export interface PartykitSyncOptions extends Omit<ProviderOptions, 'awareness'> {
  /** The host of the party, as `my-app.me.partykit.dev` or `127.0.0.1:1999`. */
  host: string
  room: string
}

/**
 * Syncs a Yjs document and its awareness with a y-partykit party. Throws an `EngineError` for a
 * document of another engine. `provider.destroy()` stops the sync, and the handle stays usable.
 */
export function partykitSync(handle: DocHandle, options: PartykitSyncOptions): YPartyKitProvider {
  const yjs = requireYjs(handle, 'PartyKit')
  const { host, room, ...rest } = options
  return new YPartyKitProvider(host, room, yjs.doc, { ...rest, awareness: yjs.yAwareness })
}

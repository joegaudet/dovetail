// The Hocuspocus adapter: doc sync and presence for a Yjs document (ADR 0003, ADR 0017). The
// provider uses the Yjs document and the awareness of the handle, so presence needs no bridge.
import { HocuspocusProvider } from '@hocuspocus/provider'
import type { HocuspocusProviderConfiguration } from '@hocuspocus/provider'
import type { DocHandle } from '@dovetail-ts/crdt'
import { requireYjs } from './yjs'

export { EngineError } from './engine-error'

/** The name of this package. */
export const PACKAGE_NAME = '@dovetail-ts/hocuspocus'

/** A kind of adapter (ADR 0003). */
export type AdapterKind = 'StoreFeed' | 'DocSync' | 'Presence'

/** The kinds that this adapter supports. */
export const kinds = ['DocSync', 'Presence'] as const satisfies readonly AdapterKind[]

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/** The provider configuration without `document` and `awareness`: the handle gives them. */
export type HocuspocusSyncOptions = DistributiveOmit<
  HocuspocusProviderConfiguration,
  'document' | 'awareness'
>

/** The doc sync and the presence of one document. */
export interface HocuspocusSync {
  /** The provider, for its events (`synced`, `status`) and `sendStateless`. */
  readonly provider: HocuspocusProvider
  /** Stops the sync. The handle and its awareness stay usable. */
  destroy(): void
}

/**
 * Syncs a Yjs document and its awareness with a Hocuspocus server. Throws an `EngineError` for
 * a document of another engine.
 */
export function hocuspocusSync(handle: DocHandle, options: HocuspocusSyncOptions): HocuspocusSync {
  const yjs = requireYjs(handle, 'Hocuspocus')
  const provider = new HocuspocusProvider({
    ...options,
    document: yjs.doc,
    awareness: keepAlive(yjs.yAwareness),
  })
  return { provider, destroy: () => provider.destroy() }
}

/**
 * The awareness of the handle, but `destroy` does nothing. `HocuspocusProvider.destroy` destroys
 * its awareness, and the handle owns this one. The provider still removes the local state, so
 * the peers see that this client left.
 *
 * shortcut: the provider keeps two listeners on the awareness after destroy, so each provider
 * stays in memory while the handle lives. Remove them when Hocuspocus lets a provider do so.
 */
function keepAlive<T extends object & { destroy(): void }>(awareness: T): T {
  return new Proxy(awareness, {
    get(target, key) {
      if (key === 'destroy') return () => {}
      const value: unknown = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

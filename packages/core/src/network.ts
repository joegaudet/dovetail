/** Tells if the device is online. `NetworkSwitch` of the test support has this shape. */
export interface NetworkSignal {
  readonly isOnline: boolean
  /** Calls `listener` when the online state can have changed. Returns a function that stops it. */
  subscribe(listener: () => void): () => void
}

/** A network signal that is always online. */
export const ALWAYS_ONLINE: NetworkSignal = Object.freeze({
  isOnline: true,
  subscribe: () => () => {},
})

/**
 * The network signal of the browser: `navigator.onLine` and the `online` and `offline` events
 * of `target` (the global scope by default). Without a browser, it is always online.
 */
export function browserNetwork(target: EventTarget | undefined = globalThis): NetworkSignal {
  if (typeof navigator === 'undefined' || typeof target?.addEventListener !== 'function') {
    return ALWAYS_ONLINE
  }
  return {
    get isOnline() {
      return navigator.onLine
    },
    subscribe(listener) {
      target.addEventListener('online', listener)
      target.addEventListener('offline', listener)
      return () => {
        target.removeEventListener('online', listener)
        target.removeEventListener('offline', listener)
      }
    },
  }
}

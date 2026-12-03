// The parts of Web Locks and BroadcastChannel that the sync client uses. Tests give fakes, so
// one page can act as two tabs.

/** `navigator.locks` has this shape. */
export interface LockManagerLike {
  /** Calls `callback` when the lock `name` is free, and holds the lock until its promise ends. */
  request(name: string, callback: (lock: unknown) => Promise<void>): Promise<unknown>
}

/** A `BroadcastChannel` has this shape. */
export interface ChannelLike {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void
  close(): void
}

/** A lock manager for a page with no Web Locks: each request gets the lock at once. */
export const LOCAL_LOCKS: LockManagerLike = Object.freeze({
  async request(_name: string, callback: (lock: unknown) => Promise<void>) {
    await callback(null)
  },
})

/** The Web Locks of the browser, or LOCAL_LOCKS when the browser has none. */
export function browserLocks(): LockManagerLike {
  return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks : LOCAL_LOCKS
}

/** A BroadcastChannel with the name `name`, or undefined when the browser has none. */
export function browserChannel(name: string): ChannelLike | undefined {
  return typeof BroadcastChannel === 'function' ? new BroadcastChannel(name) : undefined
}

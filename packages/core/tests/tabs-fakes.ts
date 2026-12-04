// In-memory Web Locks and BroadcastChannel, so a test can run two tabs in one page.
import type { ChannelLike, LockManagerLike } from '../src/index.ts'

/** The Web Locks of one origin: exclusive locks, granted in the order of the requests. */
export class FakeLocks implements LockManagerLike {
  #held = new Set<string>()
  #waiting = new Map<string, (() => void)[]>()

  async request(name: string, callback: (lock: unknown) => Promise<void>): Promise<void> {
    if (this.#held.has(name)) {
      await new Promise<void>(resolve => {
        const queue = this.#waiting.get(name) ?? []
        queue.push(resolve)
        this.#waiting.set(name, queue)
      })
    }
    this.#held.add(name)
    try {
      await callback({ name })
    } finally {
      const next = this.#waiting.get(name)?.shift()
      if (next) next()
      else this.#held.delete(name)
    }
  }
}

/** The BroadcastChannels of one origin. `channel()` gives the channel of one tab. */
export class FakeChannels {
  #channels = new Set<FakeChannel>()

  channel(): FakeChannel {
    const channel = new FakeChannel(this)
    this.#channels.add(channel)
    return channel
  }

  /** @internal */
  post(from: FakeChannel, data: unknown): void {
    for (const channel of this.#channels) {
      if (channel !== from) queueMicrotask(() => channel.deliver(structuredClone(data)))
    }
  }

  /** @internal */
  remove(channel: FakeChannel): void {
    this.#channels.delete(channel)
  }
}

class FakeChannel implements ChannelLike {
  #listeners = new Set<(event: MessageEvent) => void>()
  #closed = false

  constructor(readonly hub: FakeChannels) {}

  postMessage(data: unknown): void {
    if (!this.#closed) this.hub.post(this, data)
  }

  addEventListener(_type: 'message', listener: (event: MessageEvent) => void): void {
    this.#listeners.add(listener)
  }

  close(): void {
    this.#closed = true
    this.hub.remove(this)
  }

  deliver(data: unknown): void {
    if (this.#closed) return
    const event = new MessageEvent('message', { data })
    for (const listener of [...this.#listeners]) listener(event)
  }
}

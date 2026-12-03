/** The modes of the network. */
export type NetworkMode = 'online' | 'offline' | 'slow' | 'flaky'

export interface NetworkSwitchOptions {
  /** The delay of each message in the slow mode, in milliseconds. The default is 500. */
  latency?: number
  /** The chance that a message drops its connection in the flaky mode. The default is 0.2. */
  dropRate?: number
  /** The seed of the flaky mode. The same seed gives the same drops. */
  seed?: number
  /** Gets the `online` and `offline` events of the browser, as `window` does. */
  target?: EventTarget
}

/**
 * The network of a test: online, offline, slow or flaky. The fake transport reads it for each
 * message. With a `target`, it also sends the `online` and `offline` events that the client
 * code listens for.
 */
export class NetworkSwitch {
  #mode: NetworkMode = 'online'
  #listeners = new Set<(mode: NetworkMode) => void>()
  #latency: number
  #dropRate: number
  #seed: number
  #target: EventTarget | undefined

  constructor(options: NetworkSwitchOptions = {}) {
    this.#latency = options.latency ?? 500
    this.#dropRate = options.dropRate ?? 0.2
    this.#seed = options.seed ?? 1
    this.#target = options.target
  }

  get mode(): NetworkMode {
    return this.#mode
  }

  get isOnline(): boolean {
    return this.#mode !== 'offline'
  }

  set(mode: NetworkMode): void {
    if (mode === this.#mode) return
    const wasOnline = this.isOnline
    this.#mode = mode
    if (wasOnline !== this.isOnline)
      this.#target?.dispatchEvent(new Event(this.isOnline ? 'online' : 'offline'))
    for (const listener of [...this.#listeners]) listener(mode)
  }

  /** Calls `listener` on each change of the mode. Returns a function that stops it. */
  subscribe(listener: (mode: NetworkMode) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** The delay of the next message, in milliseconds. */
  delay(): number {
    return this.#mode === 'slow' ? this.#latency : 0
  }

  /** True when the next message drops its connection. Only the flaky mode drops. */
  drops(): boolean {
    return this.#mode === 'flaky' && this.#random() < this.#dropRate
  }

  /** mulberry32: a small seeded generator, so a flaky test runs the same way each time. */
  #random(): number {
    let t = (this.#seed = (this.#seed + 0x6d2b79f5) | 0)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

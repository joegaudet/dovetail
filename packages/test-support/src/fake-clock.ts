interface Timer {
  id: number
  at: number
  /** The period of an interval. Zero for a timeout. */
  every: number
  run: () => void
}

/** The most timers that `runAll` runs before it decides that the timers loop. */
const RUN_ALL_LIMIT = 10_000

/**
 * A clock that moves only when a test tells it to. It has the timer methods of the browser,
 * so a test gives it to the code in place of the real timers: backoff, heartbeats, the
 * delays of the fake transport.
 */
export class FakeClock {
  #now: number
  #nextId = 1
  #timers: Timer[] = []

  constructor(start = 0) {
    this.#now = start
  }

  /** The time in milliseconds, as `Date.now()`. */
  now(): number {
    return this.#now
  }

  /** The number of timers that have not run yet. */
  get pending(): number {
    return this.#timers.length
  }

  setTimeout(run: () => void, delay = 0): number {
    return this.#add(run, delay, 0)
  }

  clearTimeout(id: number | undefined): void {
    this.#timers = this.#timers.filter(timer => timer.id !== id)
  }

  setInterval(run: () => void, every: number): number {
    return this.#add(run, every, Math.max(1, every))
  }

  clearInterval(id: number | undefined): void {
    this.clearTimeout(id)
  }

  /** Moves the clock `ms` forward, and runs each timer that comes due, in time order. */
  tick(ms: number): void {
    if (ms < 0) throw new Error('FakeClock.tick: the clock cannot move back')
    const end = this.#now + ms
    for (let timer = this.#next(end); timer; timer = this.#next(end)) this.#fire(timer)
    this.#now = end
  }

  /** Runs each timer, also the timers that they set, and moves the clock to the last one. */
  runAll(): void {
    for (let count = 0; this.#timers.length > 0; count++) {
      if (count >= RUN_ALL_LIMIT) {
        throw new Error(
          `FakeClock.runAll: more than ${RUN_ALL_LIMIT} timers; a timer sets itself again`,
        )
      }
      const timer = this.#next(Infinity)
      if (timer) this.#fire(timer)
    }
  }

  #add(run: () => void, delay: number, every: number): number {
    const id = this.#nextId++
    this.#timers.push({ id, at: this.#now + Math.max(0, delay), every, run })
    return id
  }

  /** The first timer due at or before `end`. Equal times run in the order that they were set. */
  #next(end: number): Timer | undefined {
    let first: Timer | undefined
    for (const timer of this.#timers) {
      if (timer.at <= end && (!first || timer.at < first.at)) first = timer
    }
    return first
  }

  #fire(timer: Timer): void {
    this.#now = timer.at
    if (timer.every > 0) timer.at += timer.every
    else this.#timers = this.#timers.filter(t => t !== timer)
    timer.run()
  }
}

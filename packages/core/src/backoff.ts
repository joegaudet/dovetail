/** The steps of a backoff: the first delay and the largest delay, in milliseconds. */
export interface BackoffOptions {
  /** The delay of the first retry. The default is 500. */
  base?: number
  /** The largest delay. The default is 30 000. */
  max?: number
}

/**
 * The delay before retry number `attempt` (0 is the first retry). The step doubles for each
 * attempt, up to `max`. The jitter makes the delay a value between half the step and the full
 * step, so many clients do not retry at the same time.
 */
export function backoffDelay(
  attempt: number,
  { base = 500, max = 30_000 }: BackoffOptions = {},
  random: () => number = Math.random,
): number {
  const step = Math.min(max, base * 2 ** attempt)
  return step / 2 + (random() * step) / 2
}

/** The timer methods that Dovetail uses. A `FakeClock` and the global scope both have them. */
export interface Timers {
  setTimeout(run: () => void, ms: number): unknown
  clearTimeout(id: unknown): void
}

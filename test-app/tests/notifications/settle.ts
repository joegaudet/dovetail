import type { FakeClock } from '@dovetail-ts/test-support'

/** Runs the timers of `clock`, the promise jobs and the IndexedDB requests until all is done. */
export async function settle(clock: FakeClock, ms = 0): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await new Promise<void>(resolve => setTimeout(resolve, 0))
    clock.tick(0)
  }
  if (ms > 0) {
    clock.tick(ms)
    await settle(clock)
  }
}

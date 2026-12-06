import { ComponentHarness, Harness, testId } from '@harnessed-ts/core'
import type { EnvConfig } from '@harnessed-ts/core'

/**
 * A value that the test reads outside the page: the warnings of a server, the ops in a sink,
 * the document of a peer, or the result of an IndexedDB request. Harnessed 0.11 gives `should`
 * only to the methods of a harness, so this harness has one read, `value`, that calls the read of
 * the test. Under `retryAssertions`, a `should` on it reads again on each try. It reads no
 * element, so its host is never looked up.
 *
 * ```ts
 * await RecordedHarness.of(ember(), () => warnings).value().should.deep.equal([])
 * ```
 */
@Harness({ host: testId('dovetail-recorded') })
export class RecordedHarness<T = unknown> extends ComponentHarness {
  /**
   * The read of the test. A public field and not a `#private` one: `should` wraps the harness in
   * a proxy, and the proxy has no private fields.
   */
  reader: () => T | Promise<T> = () => {
    throw new Error('RecordedHarness: give the read with RecordedHarness.of')
  }

  /** A harness that reads `read` in `env`. */
  static of<T>(env: EnvConfig, read: () => T | Promise<T>): RecordedHarness<T> {
    const harness = new RecordedHarness<T>(env)
    harness.reader = read
    return harness
  }

  /** The value now. */
  async value(): Promise<T> {
    return this.reader()
  }
}

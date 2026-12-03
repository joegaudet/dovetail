import { Harness, testId } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * `<Dovetail::DeadLetters>`: the writes that the server refused. `state()` is `empty` or
 * `failed`.
 */
@Harness({ host: testId('dovetail-dead-letters') })
export class DeadLettersHarness extends DovetailHarness {
  /** The name of each failed write, for example `Save note 1`. */
  async titles(): Promise<string[]> {
    return this.elementBy(testId('dovetail-dead-letter-title')).texts()
  }

  /** Why the server refused each write. */
  async reasons(): Promise<string[]> {
    return this.elementBy(testId('dovetail-dead-letter-reason')).texts()
  }

  /** Sends the write at `index` again. */
  async retry(index: number): Promise<void> {
    await this.elementBy(testId('dovetail-retry')).nth(index).click()
  }

  /** Removes the write at `index`. Its change rolls back. */
  async discard(index: number): Promise<void> {
    await this.elementBy(testId('dovetail-discard')).nth(index).click()
  }
}

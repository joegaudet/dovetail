import { Harness, testId } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'
import { sizeOf } from './presence'

/**
 * `<Dovetail::DeadLetters>`: the writes that the server refused. `state()` is `empty` or
 * `failed`.
 */
@Harness({ host: testId('dovetail-dead-letters') })
export class DeadLettersHarness extends DovetailHarness {
  /** The text of the hidden live region, for example `1 change failed`. Empty with no failures. */
  async summary(): Promise<string> {
    return (await this.#summary().text()).trim()
  }

  /** The size of the hidden live region on the screen, as `width x height`. Hidden is `1x1`. */
  async summarySize(): Promise<string> {
    return sizeOf(this.#summary())
  }

  #summary() {
    return this.elementBy(testId('dovetail-dead-letters-summary'))
  }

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

import { Harness, testId } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * One pane of the live demo (`test-app/app/demo/pane.gts`): the offline switch and the comment
 * form. Each pane has its own test id, so find it with
 * `DemoPaneHarness.at(ember(), testId('demo-pane-ana'))`.
 */
@Harness({ host: testId('demo-pane') })
export class DemoPaneHarness extends DovetailHarness {
  /** True when the offline switch of the pane is on. */
  async isOffline(): Promise<boolean> {
    return (await this.#offline().attribute('aria-checked')) === 'true'
  }

  /** Turns on the offline switch. It does nothing when the pane is offline. */
  async goOffline(): Promise<void> {
    if (!(await this.isOffline())) await this.#offline().click()
  }

  /** Turns off the offline switch. It does nothing when the pane is online. */
  async goOnline(): Promise<void> {
    if (await this.isOffline()) await this.#offline().click()
  }

  /** Types `text` in the comment field and sends the form. */
  async comment(text: string): Promise<void> {
    await this.elementBy(testId('demo-comment-input')).fill(text)
    await this.elementBy(testId('demo-comment-submit')).click()
  }

  #offline() {
    return this.elementBy(testId('demo-offline'))
  }
}

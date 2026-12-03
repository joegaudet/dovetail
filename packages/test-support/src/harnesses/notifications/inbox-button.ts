import { ByTestId, Harness, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * `<Dovetail::InboxButton>`: the button with the unread count. Its state is `unread` or
 * `empty`.
 */
@Harness({ host: testId('dovetail-inbox-button') })
export class InboxButtonHarness extends DovetailHarness {
  @ByTestId('dovetail-unread-count') private accessor badge!: Query

  /** The unread count that the badge shows, as text. `0` when the badge is not there. */
  async unread(): Promise<string> {
    return (await this.badge.isAbsent()) ? '0' : (await this.badge.text()).trim()
  }

  /** The accessible name of the button, as "Inbox, 3 unread". */
  async label(): Promise<string | null> {
    return this.self.attribute('aria-label')
  }

  /** Presses the button. */
  async click(): Promise<void> {
    await this.self.click()
  }
}

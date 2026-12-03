import { ByTestId, Harness, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * `<Dovetail::ActivityFeed>`: the live list of activity groups. Its state is `empty`,
 * `loading` or `ready`.
 */
@Harness({ host: testId('dovetail-activity-feed') })
export class ActivityFeedHarness extends DovetailHarness {
  @ByTestId('dovetail-activity-text') private accessor texts!: Query
  @ByTestId('dovetail-load-older') private accessor loadOlderButton!: Query

  /** The texts of the groups, the newest first, as "ana edited 3 notes". */
  async groups(): Promise<string[]> {
    return (await this.texts.texts()).map(text => text.trim())
  }

  /** True when the "Load older" button is there. */
  async hasMore(): Promise<boolean> {
    return !(await this.loadOlderButton.isAbsent())
  }

  async loadOlder(): Promise<void> {
    await this.loadOlderButton.click()
  }
}

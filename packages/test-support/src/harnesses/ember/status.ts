import { Harness, testId } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * `<Dovetail::ConnectionBadge>`. `state()` is `online`, `connecting`, `reconnecting` or
 * `offline`. `text()` is the label, for example `Offline · 3 queued`.
 */
@Harness({ host: testId('dovetail-connection-badge') })
export class ConnectionBadgeHarness extends DovetailHarness {
  /** The number of queued writes that the badge shows. */
  async queued(): Promise<number> {
    return Number(await this.self.attribute('data-queued'))
  }
}

/**
 * `<Dovetail::SyncStatus>`. `state()` is `saved`, `syncing` or `offline`. `text()` is the
 * message, for example `Syncing 3 changes`.
 */
@Harness({ host: testId('dovetail-sync-status') })
export class SyncStatusHarness extends DovetailHarness {}

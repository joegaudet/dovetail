import { ByRole, Harness, role } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * The toasts that `<Dovetail::ToastBridge>` shows in the Joinery `<Toaster>`. The host is the
 * region of the Toaster ("Notifications alt+T"). `@ember-joinery/test-support` is not a
 * dependency, so this harness reads the toasts by their roles.
 */
@Harness({ host: role('region', { name: /^Notifications/ }) })
export class ToastBridgeHarness extends DovetailHarness {
  @ByRole('listitem') private accessor items!: Query

  /** The text of each toast, the newest first. */
  async toasts(): Promise<string[]> {
    if (await this.isAbsent()) return []
    return (await this.items.texts()).map(text => text.replace(/\s+/g, ' ').trim())
  }

  /** The type of each toast (`default`, `success`, `warning` or `error`), the newest first. */
  async types(): Promise<(string | null)[]> {
    if (await this.isAbsent()) return []
    return this.items.map(item => item.attribute('data-type'))
  }
}

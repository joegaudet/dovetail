import { ByRole, ByTestId, Harness, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/** One notification of the inbox. Its state is `unread` or `read`. */
@Harness({ host: testId('dovetail-notification') })
export class NotificationRowHarness extends DovetailHarness {
  @ByTestId('dovetail-notification-text') private accessor body!: Query
  @ByTestId('dovetail-mark-read') private accessor markReadButton!: Query
  @ByTestId('dovetail-archive') private accessor archiveButton!: Query

  /** The text of the notification. */
  override async text(): Promise<string> {
    return (await this.body.text()).trim()
  }

  async markRead(): Promise<void> {
    await this.markReadButton.click()
  }

  async archive(): Promise<void> {
    await this.archiveButton.click()
  }

  /** True when the item has a "Mark as read" button. */
  async canMarkRead(): Promise<boolean> {
    return !(await this.markReadButton.isAbsent())
  }
}

/**
 * `<Dovetail::Inbox>`: the panel with the Unread and All tabs. Its state is `loading`,
 * `error`, `empty` or `ready`.
 */
@Harness({ host: testId('dovetail-inbox') })
export class InboxHarness extends DovetailHarness {
  @ByRole('tab', { name: /^Unread/ }) private accessor unreadTab!: Query
  @ByRole('tab', { name: /^All/ }) private accessor allTab!: Query
  @ByTestId('dovetail-mark-all-read') private accessor markAllButton!: Query
  @ByTestId('dovetail-load-more') private accessor loadMoreButton!: Query
  @ByTestId('dovetail-inbox-empty') private accessor emptyState!: Query
  @ByTestId('dovetail-inbox-error') private accessor errorState!: Query
  @ByTestId('dovetail-retry') private accessor retryButton!: Query
  @ByTestId('dovetail-notification-text') private accessor texts!: Query

  /** The notification at `index` of the open tab. */
  notification(index: number): NotificationRowHarness {
    return this.childHarness(NotificationRowHarness).nth(index)
  }

  /** The texts of the notifications of the open tab, top to bottom. */
  async notifications(): Promise<string[]> {
    return (await this.texts.texts()).map(text => text.trim())
  }

  /** The states (`unread` or `read`) of the notifications of the open tab. */
  async states(): Promise<(string | null)[]> {
    return this.childHarness(NotificationRowHarness).map(row => row.state())
  }

  /** The text of the selected tab, as "Unread 2" or "All". */
  async selectedTab(): Promise<string> {
    const unread = (await this.unreadTab.attribute('aria-selected')) === 'true'
    return ((await (unread ? this.unreadTab : this.allTab).text()) ?? '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  /** Presses a key (as `ArrowRight`) on the selected tab. The arrow keys move between the tabs. */
  async pressOnTab(key: string): Promise<void> {
    const unread = (await this.unreadTab.attribute('aria-selected')) === 'true'
    const tab = unread ? this.unreadTab : this.allTab
    await tab.focus()
    await tab.press(key)
  }

  /**
   * The accessible name of the element with the keyboard focus (its `aria-label`, or else its
   * text), or null when the focus is not in the inbox. Harnessed has no query for the focus, so
   * this reads the document of the browser driver.
   */
  async focused(): Promise<string | null> {
    const active = globalThis.document?.activeElement
    if (!active?.closest('[data-test-dovetail-inbox]')) return null
    return (active.getAttribute('aria-label') ?? active.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim()
  }

  async showUnread(): Promise<void> {
    await this.unreadTab.click()
  }

  async showAll(): Promise<void> {
    await this.allTab.click()
  }

  async markRead(index: number): Promise<void> {
    await this.notification(index).markRead()
  }

  async archive(index: number): Promise<void> {
    await this.notification(index).archive()
  }

  async markAllRead(): Promise<void> {
    await this.markAllButton.click()
  }

  /** True when "Mark all as read" can be pressed. */
  async canMarkAllRead(): Promise<boolean> {
    return this.markAllButton.isEnabled()
  }

  /** True when the "Load more" button is there. */
  async hasMore(): Promise<boolean> {
    return !(await this.loadMoreButton.isAbsent())
  }

  async loadMore(): Promise<void> {
    await this.loadMoreButton.click()
  }

  /** The text of the empty state, or null when it is not there. */
  async emptyText(): Promise<string | null> {
    return (await this.emptyState.isAbsent()) ? null : (await this.emptyState.text()).trim()
  }

  /** The text of the error state, or null when it is not there. */
  async errorText(): Promise<string | null> {
    if (await this.errorState.isAbsent()) return null
    return (await this.errorState.text()).replace(/\s+/g, ' ').trim()
  }

  async retry(): Promise<void> {
    await this.retryButton.click()
  }
}

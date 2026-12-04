import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { Alert, Badge, Button, Empty, Item, ItemGroup, Tabs } from '@ember-joinery/ember'
import type { NotificationInbox, NotificationItem } from '../../inbox.ts'
import { formatTime } from '../../format.ts'

/** The tabs of the inbox. */
export type InboxTab = 'unread' | 'all'

export interface InboxSignature {
  Element: HTMLElement
  Args: {
    inbox: NotificationInbox
    /** The first tab. The default is `unread`. */
    tab?: InboxTab
  }
}

/**
 * The inbox panel: the Unread and All tabs, mark read, mark all read, archive, load more, and
 * the empty and error states. Its `data-state` is `loading`, `error`, `empty` or `ready`.
 */
export default class Inbox extends Component<InboxSignature> {
  @tracked tab: InboxTab = this.args.tab ?? 'unread'

  get inbox(): NotificationInbox {
    return this.args.inbox
  }

  get items(): NotificationItem[] {
    return this.tab === 'unread' ? this.inbox.unreadItems : this.inbox.items
  }

  get state(): string {
    if (this.inbox.state === 'error') return 'error'
    if (!this.inbox.loaded) return 'loading'
    return this.items.length ? 'ready' : 'empty'
  }

  get busy(): boolean {
    return this.inbox.state === 'loading'
  }

  get emptyText(): string {
    return this.tab === 'unread' ? 'You are all caught up.' : 'No notifications yet.'
  }

  get status(): string {
    return this.inbox.unread
      ? `${this.inbox.unread} unread notifications`
      : 'No unread notifications'
  }

  select = (value: string): void => {
    this.tab = value === 'all' ? 'all' : 'unread'
  }

  markRead = (item: NotificationItem, event: Event): void => {
    if (this.tab === 'unread') this.#keepFocus(event)
    void this.inbox.markRead(item.id)
  }

  archive = (item: NotificationItem, event: Event): void => {
    this.#keepFocus(event)
    void this.inbox.archive(item.id)
  }
  markAllRead = (): void => void this.inbox.markAllRead()
  loadMore = (): void => void this.inbox.loadMore()
  retry = (): void => void this.inbox.retry()

  /**
   * The row of the pressed button goes from the list. The focus goes first to the first button
   * of the next row, or of the row before, or to the selected tab. Those stay in the page.
   */
  #keepFocus(event: Event): void {
    const row = (event.currentTarget as HTMLElement).closest('li')
    const section = row?.closest('section')
    if (!row || !section) return
    const next = row.nextElementSibling ?? row.previousElementSibling
    const target =
      next?.querySelector('button') ?? section.querySelector('[role="tab"][aria-selected="true"]')
    if (target instanceof HTMLElement) target.focus()
  }

  <template>
    <section
      aria-label='Inbox'
      aria-busy={{if this.busy 'true'}}
      data-test-dovetail-inbox
      data-state={{this.state}}
      style='display:flex;flex-direction:column;gap:0.75rem;color:var(--foreground)'
      ...attributes
    >
      <header style='display:flex;align-items:center;justify-content:space-between;gap:0.5rem'>
        <h2 style='margin:0;font-size:1rem;font-weight:600'>Inbox</h2>
        <Button
          @variant='ghost'
          @size='sm'
          type='button'
          disabled={{if this.inbox.unread false true}}
          data-test-dovetail-mark-all-read
          {{on 'click' this.markAllRead}}
        >Mark all as read</Button>
      </header>
      <span
        role='status'
        style='position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0'
      >{{this.status}}</span>

      {{#if this.inbox.error}}
        <Alert data-test-dovetail-inbox-error as |a|>
          <a.Title>The inbox could not reach the server.</a.Title>
          <a.Description>{{this.inbox.error}}</a.Description>
          <a.Action>
            <Button
              @size='xs'
              @variant='outline'
              type='button'
              data-test-dovetail-retry
              {{on 'click' this.retry}}
            >Retry</Button>
          </a.Action>
        </Alert>
      {{/if}}

      <Tabs @value={{this.tab}} @onValueChange={{this.select}} as |t|>
        <t.List>
          <t.Trigger @value='unread'>
            Unread
            {{#if this.inbox.unread}}
              <Badge @variant='secondary'>{{this.inbox.unread}}</Badge>
            {{/if}}
          </t.Trigger>
          <t.Trigger @value='all'>All</t.Trigger>
        </t.List>
        <t.Content @value={{this.tab}}>
          {{#if this.items.length}}
            <ItemGroup
              @as='ul'
              aria-label='Notifications'
              style='list-style:none;padding:0;margin:0'
            >
              {{#each this.items key='id' as |item|}}
                <Item
                  @as='li'
                  @size='sm'
                  @variant={{if item.read 'default' 'muted'}}
                  data-test-dovetail-notification
                  data-state={{if item.read 'read' 'unread'}}
                  as |i|
                >
                  <i.Content>
                    <i.Title data-test-dovetail-notification-text>
                      {{this.inbox.describe item}}
                    </i.Title>
                    <i.Description>
                      {{#unless item.read}}<span
                          style='position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0'
                        >Unread. </span>{{/unless}}
                      <time datetime={{item.createdAt}}>{{formatTime item.createdAt}}</time>
                    </i.Description>
                  </i.Content>
                  <i.Actions>
                    {{#unless item.read}}
                      <Button
                        @size='xs'
                        @variant='ghost'
                        type='button'
                        aria-label='Mark as read: {{this.inbox.describe item}}'
                        data-test-dovetail-mark-read
                        {{on 'click' (fn this.markRead item)}}
                      >Mark as read</Button>
                    {{/unless}}
                    <Button
                      @size='xs'
                      @variant='ghost'
                      type='button'
                      aria-label='Archive: {{this.inbox.describe item}}'
                      data-test-dovetail-archive
                      {{on 'click' (fn this.archive item)}}
                    >Archive</Button>
                  </i.Actions>
                </Item>
              {{/each}}
            </ItemGroup>
          {{else if this.inbox.loaded}}
            <Empty data-test-dovetail-inbox-empty as |e|>
              <e.Header>
                <e.Title>{{this.emptyText}}</e.Title>
              </e.Header>
            </Empty>
          {{/if}}
          {{#if this.inbox.hasMore}}
            <Button
              @variant='outline'
              @size='sm'
              type='button'
              disabled={{this.busy}}
              data-test-dovetail-load-more
              {{on 'click' this.loadMore}}
            >Load more</Button>
          {{/if}}
        </t.Content>
      </Tabs>
    </section>
  </template>
}

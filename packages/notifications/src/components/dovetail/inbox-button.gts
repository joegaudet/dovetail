import Component from '@glimmer/component'
import { Badge, Button } from '@ember-joinery/ember'
import type { NotificationInbox } from '../../inbox.ts'
import { translate } from '../../i18n.ts'
import { messages } from '../../messages.ts'

export interface InboxButtonSignature {
  /** A Joinery `<Button>`. Give it `{{on "click"}}` to open the inbox. */
  Element: HTMLButtonElement | HTMLAnchorElement
  Args: {
    inbox: NotificationInbox
  }
}

/**
 * The button of the inbox, with the unread count of the user. The count is the same in all
 * tabs. Its `data-state` is `unread` or `empty`.
 */
export default class InboxButton extends Component<InboxButtonSignature> {
  get unread(): number {
    return this.args.inbox.unread
  }

  get badge(): string {
    return this.unread > 99 ? '99+' : String(this.unread)
  }

  get label(): string {
    return this.unread
      ? translate(this, messages.inboxButtonUnread, { count: this.unread })
      : translate(this, messages.inboxButtonEmpty)
  }

  <template>
    <Button
      @variant='ghost'
      type='button'
      aria-label={{this.label}}
      data-test-dovetail-inbox-button
      data-state={{if this.unread 'unread' 'empty'}}
      ...attributes
    >
      {{translate this messages.inboxButtonText}}
      {{#if this.unread}}
        <Badge data-test-dovetail-unread-count aria-hidden='true'>{{this.badge}}</Badge>
      {{/if}}
    </Button>
  </template>
}

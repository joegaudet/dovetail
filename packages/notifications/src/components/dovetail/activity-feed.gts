import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { Button, Empty, Item, ItemGroup } from '@ember-joinery/ember'
import type { ResourceIdentifier } from '@dovetail-ts/protocol'
import { describeGroup, groupActivity } from '../../activity.ts'
import type { ActivityEvent, ActivityGroup } from '../../activity.ts'
import { formatTime } from '../../format.ts'
import { whenVisible } from '../../when-visible.ts'
import { translate, type Translate } from '../../i18n.ts'
import { messages } from '../../messages.ts'

export interface ActivityFeedSignature {
  Element: HTMLElement
  Args: {
    /** The events: notifications (`notificationActivity`), Tiptap events (`ActivityLog`) or any. */
    events: readonly ActivityEvent[]
    /** Shows only the events of this record, room, document or team. */
    scope?: ResourceIdentifier
    /** The time in milliseconds that one group can span. The default is 5 minutes. */
    window?: number
    /** The name of an actor id. The default is the id. */
    actorName?: (id: string) => string
    /** The text of a group. The default is `describeGroup`, as "Ana edited 3 notes". */
    describe?: (group: ActivityGroup) => string
    /** True when older events exist. */
    hasMore?: boolean
    /** Loads older events. The feed calls it when its end becomes visible, or on "Load older". */
    onLoadOlder?: () => Promise<void> | void
  }
}

/**
 * A live list of activity for a scope, in groups of one actor and one verb ("Ana edited 3
 * notes"), the newest first. Its `data-state` is `empty`, `loading` or `ready`.
 */
export default class ActivityFeed extends Component<ActivityFeedSignature> {
  @tracked loading = false

  t: Translate = (message, values) => translate(this, message, values)

  get groups(): ActivityGroup[] {
    const { events, scope, window } = this.args
    return groupActivity(events, {
      ...(scope ? { scope } : {}),
      ...(window !== undefined ? { window } : {}),
    })
  }

  get state(): string {
    if (this.loading) return 'loading'
    return this.groups.length ? 'ready' : 'empty'
  }

  text = (group: ActivityGroup): string =>
    this.args.describe?.(group) ?? describeGroup(group, this.args.actorName)

  loadOlder = async (): Promise<void> => {
    if (this.loading || !this.args.hasMore || !this.args.onLoadOlder) return
    this.loading = true
    try {
      await this.args.onLoadOlder()
    } finally {
      this.loading = false
    }
  }

  <template>
    <section
      aria-label={{this.t messages.activityLabel}}
      aria-busy={{if this.loading 'true'}}
      data-test-dovetail-activity-feed
      data-state={{this.state}}
      style='display:flex;flex-direction:column;gap:0.5rem;color:var(--foreground)'
      ...attributes
    >
      {{#if this.groups.length}}
        <ItemGroup @as='ol' style='list-style:none;padding:0;margin:0'>
          {{#each this.groups key='key' as |group|}}
            <Item @as='li' @size='sm' data-test-dovetail-activity-group as |i|>
              <i.Content>
                <i.Title data-test-dovetail-activity-text>{{this.text group}}</i.Title>
                <i.Description>
                  <time datetime={{group.createdAt}}>{{formatTime group.createdAt}}</time>
                </i.Description>
              </i.Content>
            </Item>
          {{/each}}
        </ItemGroup>
      {{else}}
        <Empty as |e|>
          <e.Header>
            <e.Title>{{this.t messages.activityEmpty}}</e.Title>
          </e.Header>
        </Empty>
      {{/if}}
      {{#if @hasMore}}
        <Button
          @variant='outline'
          @size='sm'
          type='button'
          disabled={{this.loading}}
          data-test-dovetail-load-older
          {{whenVisible this.loadOlder}}
          {{on 'click' this.loadOlder}}
        >{{this.t messages.activityLoadOlder}}</Button>
      {{/if}}
    </section>
  </template>
}

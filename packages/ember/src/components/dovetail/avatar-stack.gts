import Component from '@glimmer/component'
import { htmlSafe } from '@ember/template'
import { Avatar, AvatarGroup, Tooltip } from '@ember-joinery/ember'
import type { PresenceSource } from '../../live.ts'
import { initials, people } from '../../people.ts'
import type { Person } from '../../people.ts'
import { dotColor } from '../../-private/status-dot.gts'
import { VISUALLY_HIDDEN } from '../../-private/visually-hidden.ts'
import { translate, type Translate } from '../../i18n.ts'
import { messages } from '../../messages.ts'

export interface AvatarStackSignature {
  Args: {
    /** The presence of the room: a yield of `<Dovetail::Presence>`, or any `PresenceSource`. */
    presence: PresenceSource
    /** The most avatars to show. A count shows the others. The default is 5. */
    max?: number
    /** Shows the local user first. The default is true. */
    includeSelf?: boolean
    /**
     * True for an avatar URL of a peer that the page can load. The default allows an `https:`
     * URL only (a relative URL on an `https:` page too). An avatar with a refused URL shows the initials.
     */
    allowAvatarUrl?: (url: string) => boolean
  }
  Element: HTMLDivElement
}

const STATUS = { online: messages.avatarStackOnline, away: messages.avatarStackAway }

// The trigger is a button, so each avatar takes the keyboard focus. The button has no style of
// its own; the outline of the focus stays.
const TRIGGER_STYLE = htmlSafe('padding: 0; border: 0; background: none; border-radius: 9999px')

/**
 * The people in a room: an avatar for each user, with a dot for the status (online or away),
 * and a count of the others after `@max`. The name shows on hover and on focus.
 */
export default class AvatarStack extends Component<AvatarStackSignature> {
  t: Translate = (message, values) => translate(this, message, values)

  displayName = (person: Person) =>
    person.self ? this.t(messages.avatarStackSelf, { name: person.name }) : person.name

  label = (person: Person) =>
    this.t(messages.avatarStackPerson, {
      name: this.displayName(person),
      status: this.t(STATUS[person.status]),
    })

  get list() {
    return people(this.args.presence.state, {
      max: this.args.max ?? 5,
      includeSelf: this.args.includeSelf ?? true,
      ...(this.args.allowAvatarUrl ? { allowAvatarUrl: this.args.allowAvatarUrl } : {}),
    })
  }

  get overflowLabel(): string {
    const names = this.list.hidden.map(this.displayName).join(', ')
    return this.t(messages.avatarStackOverflow, { count: this.list.hidden.length, names })
  }

  <template>
    <div
      role='group'
      aria-label={{this.t messages.avatarStackLabel}}
      data-test-dovetail-avatar-stack
      data-state={{if this.list.visible.length 'present' 'empty'}}
      data-overflow={{this.list.hidden.length}}
      ...attributes
    >
      <AvatarGroup as |g|>
        {{#each this.list.visible key='id' as |person|}}
          <Tooltip as |t|>
            <t.Trigger
              type='button'
              data-test-dovetail-avatar
              data-name={{person.name}}
              data-status={{person.status}}
              data-avatar-url={{person.avatarUrl}}
              style={{TRIGGER_STYLE}}
            >
              {{! The name and the status are the text of the button, so the name that a
                  screen reader reads and the text are the same. }}
              <span style={{VISUALLY_HIDDEN}} data-test-dovetail-avatar-label>{{this.label
                  person
                }}</span>
              <Avatar aria-hidden='true' as |a|>
                {{#if person.avatarUrl}}
                  <a.Image @src={{person.avatarUrl}} alt='' />
                {{/if}}
                <a.Fallback style='color: var(--foreground)'>{{initials person.name}}</a.Fallback>
                <a.Badge style={{dotColor person.status}} />
              </Avatar>
            </t.Trigger>
            <t.Content data-test-dovetail-avatar-tooltip>{{this.displayName person}}</t.Content>
          </Tooltip>
        {{/each}}
        {{#if this.list.hidden.length}}
          <g.Count
            role='img'
            style='color: var(--foreground)'
            aria-label={{this.overflowLabel}}
            title={{this.overflowLabel}}
          >
            +{{this.list.hidden.length}}
          </g.Count>
        {{/if}}
      </AvatarGroup>
    </div>
  </template>
}

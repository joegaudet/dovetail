import Component from '@glimmer/component'
import type { PresenceSource } from '../../live.ts'
import { typingNames } from '../../people.ts'
import { typingText } from '../../status.ts'
import { translate } from '../../i18n.ts'

export interface TypingSignature {
  Args: {
    /** The presence of the room. Call `presence.typing()` at each keystroke of the local user. */
    presence: PresenceSource
  }
  Element: HTMLParagraphElement
}

/**
 * Who types in the room: `Ana is typing`, `Ana and Ben are typing`, `3 people are typing`. It
 * is a live region, and it stays in the page when it is empty, so each change is read.
 */
export default class Typing extends Component<TypingSignature> {
  get text(): string {
    return typingText(typingNames(this.args.presence.state), (message, values) =>
      translate(this, message, values),
    )
  }

  <template>
    <p
      role='status'
      data-test-dovetail-typing
      data-state={{if this.text 'typing' 'idle'}}
      style='margin: 0; min-block-size: 1.25rem; font-size: 0.875rem; color: var(--muted-foreground)'
      ...attributes
    >{{this.text}}</p>
  </template>
}

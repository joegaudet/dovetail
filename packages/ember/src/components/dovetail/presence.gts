import Component from '@glimmer/component'
import { service } from '@ember/service'
import type Owner from '@ember/owner'
import type DovetailService from '../../services/dovetail.ts'
import type { LivePresence } from '../../live.ts'

export interface PresenceSignature {
  Args: {
    /** The room. A change of the room after the first render does nothing. */
    room: string
  }
  Blocks: { default: [LivePresence] }
}

/**
 * Yields the presence of a room (`dovetail.presence(this, room)`), and stops it when it leaves
 * the page. Give the yielded presence to the presence components.
 *
 *   <Dovetail::Presence @room="board:1" as |presence|>
 *     <Dovetail::AvatarStack @presence={{presence}} />
 *   </Dovetail::Presence>
 */
export default class Presence extends Component<PresenceSignature> {
  @service('dovetail') declare dovetail: DovetailService

  readonly presence: LivePresence

  constructor(owner: Owner, args: PresenceSignature['Args']) {
    super(owner, args)
    // shortcut: the room is read once; render a new <Presence> (for example in an {{#each}}
    // keyed on the room) to change it.
    this.presence = this.dovetail.presence(this, args.room)
  }

  <template>{{yield this.presence}}</template>
}

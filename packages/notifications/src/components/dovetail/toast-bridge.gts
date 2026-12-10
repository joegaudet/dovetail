import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { registerDestructor } from '@ember/destroyable'
import { toastsFor } from '@ember-joinery/ember'
import type { SyncClient } from '@dovetail-ts/core'
import type { NotificationInbox } from '../../inbox.ts'
import { bridgeToasts } from '../../toasts.ts'
import { translate } from '../../i18n.ts'

export interface ToastBridgeSignature {
  Args: {
    /** The new notifications of this inbox make toasts. */
    inbox?: NotificationInbox
    /** The sync events of this client (offline, back online, dead letter, rollback) make toasts. */
    client?: SyncClient
    /** The notification verbs that make a toast. The default is all verbs. */
    types?: readonly string[]
    /** The notification verbs and the sync events that never make a toast. */
    mute?: readonly string[]
  }
}

/**
 * Shows notifications and sync events in the Joinery `<Toaster>` of the app. It renders
 * nothing. It reads its arguments once, when it renders.
 */
export default class ToastBridge extends Component<ToastBridgeSignature> {
  constructor(owner: Owner, args: ToastBridgeSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      bridgeToasts({
        toasts: toastsFor(this),
        t: (message, values) => translate(this, message, values),
        ...args,
      }),
    )
  }

  <template></template>
}

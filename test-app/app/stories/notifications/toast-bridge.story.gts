// The toast bridge: press a button to send a notification, or to go offline and back online.
import { on } from '@ember/modifier'
import { Button, Toaster } from '@ember-joinery/ember'
import { InboxButton, ToastBridge } from '@dovetail-ts/notifications'
import type { SyncClient } from '@dovetail-ts/core'
import { tracked } from '@glimmer/tracking'
import { demo } from 'test-app/tests/notifications/demo'

const toasts = demo()
class Ready {
  @tracked client: SyncClient | undefined
}
const ready = new Ready()
void toasts.ready.then(client => (ready.client = client))
const send = () => void toasts.notify('mentioned', 'u3', 'Roadmap')
const offline = () => toasts.network.set('offline')
const online = () => toasts.network.set('online')
const inbox = toasts.inbox

export const story = { name: 'Notifications/ToastBridge' }

export const template = <template>
  <div
    style="display: flex; gap: 0.5rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <InboxButton @inbox={{inbox}} />
    <Button type="button" {{on "click" send}}>Send a notification</Button>
    <Button type="button" @variant="outline" {{on "click" offline}}>Go offline</Button>
    <Button type="button" @variant="outline" {{on "click" online}}>Go online</Button>
  </div>
  <Toaster />
  {{#if ready.client}}
    <ToastBridge @inbox={{inbox}} @client={{ready.client}} />
  {{/if}}
</template>

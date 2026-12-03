// Offline: "Mark as read" and "Archive" still work. The writes wait in the queue.
import { InboxButton, Inbox } from '@dovetail-ts/notifications'
import { demo } from 'test-app/tests/notifications/demo'
import { SEED } from './seed'

const offline = demo({ seed: SEED })
void offline.ready.then(() => offline.network.set('offline'))
const { inbox } = offline

export const story = { name: 'Notifications/Inbox/Offline' }

export const template = <template>
  <div
    style="max-width: 32rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <InboxButton @inbox={{inbox}} />
    <Inbox @inbox={{inbox}} />
  </div>
</template>

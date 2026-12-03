import { InboxButton } from '@dovetail-ts/notifications'
import { demo } from 'test-app/tests/notifications/demo'
import { SEED } from './seed'

const { inbox } = demo({ seed: SEED })

export const story = { name: 'Notifications/InboxButton/Unread' }

export const template = <template>
  <div style="padding: 1rem; background: var(--background); color: var(--foreground)">
    <InboxButton @inbox={{inbox}} />
  </div>
</template>

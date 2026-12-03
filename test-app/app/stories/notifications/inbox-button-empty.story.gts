import { InboxButton } from '@dovetail-ts/notifications'
import { demo } from './demo'

const { inbox } = demo()

export const story = { name: 'Notifications/InboxButton/Empty' }

export const template = <template>
  <div style="padding: 1rem; background: var(--background); color: var(--foreground)">
    <InboxButton @inbox={{inbox}} />
  </div>
</template>

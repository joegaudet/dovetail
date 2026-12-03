import { Inbox } from '@dovetail-ts/notifications'
import { demo } from 'test-app/tests/notifications/demo'

const { inbox } = demo()

export const story = { name: 'Notifications/Inbox/Empty' }

export const template = <template>
  <div
    style="max-width: 32rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <Inbox @inbox={{inbox}} />
  </div>
</template>

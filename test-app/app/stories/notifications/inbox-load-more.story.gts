import { Inbox } from '@dovetail-ts/notifications'
import { demo } from 'test-app/tests/notifications/demo'
import { SEED } from './seed'

const { inbox } = demo({ seed: SEED, inbox: { pageSize: 2 } })

export const story = { name: 'Notifications/Inbox/Load more' }

export const template = <template>
  <div
    style="max-width: 32rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <Inbox @inbox={{inbox}} @tab="all" />
  </div>
</template>

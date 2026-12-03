import { ActivityFeed } from '@dovetail-ts/notifications'
import type { ActivityEvent } from '@dovetail-ts/notifications'

const events: ActivityEvent[] = []

export const story = { name: 'Notifications/ActivityFeed/Empty' }

export const template = <template>
  <div
    style="max-width: 32rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <ActivityFeed @events={{events}} />
  </div>
</template>

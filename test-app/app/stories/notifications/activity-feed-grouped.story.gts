import { ActivityFeed, ActivityLog } from '@dovetail-ts/notifications'
import { NAMES } from 'test-app/tests/notifications/demo'

const minute = (m: number) => new Date(Date.UTC(2026, 11, 3, 10, m)).toISOString()
const activity = new ActivityLog()
for (const m of [1, 2, 3])
  activity.add({
    verb: 'edited',
    actor: 'u2',
    createdAt: minute(m),
    target: { type: 'note', id: `n${m}` },
  })
activity.add({
  verb: 'commented',
  actor: 'u3',
  createdAt: minute(20),
  target: { type: 'note', id: 'n1' },
})
activity.add({ verb: 'restored', actor: 'u4', createdAt: minute(40) })
const name = (id: string) => NAMES[id] ?? id

export const story = { name: 'Notifications/ActivityFeed/Grouped' }

export const template = <template>
  <div
    style="max-width: 32rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <ActivityFeed @events={{activity.events}} @actorName={{name}} />
  </div>
</template>

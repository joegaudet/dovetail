// The notifications of the inbox as a feed. Older pages load when "Load older" comes into view.
import { ActivityFeed, notificationActivity } from '@dovetail-ts/notifications'
import { NAMES, demo } from 'test-app/tests/notifications/demo'
import { SEED } from './seed'

const { inbox } = demo({ seed: SEED, inbox: { pageSize: 2 } })
const name = (id: string) => NAMES[id] ?? id
const loadOlder = () => inbox.loadMore()

export const story = { name: 'Notifications/ActivityFeed/Load more' }

export const template = <template>
  <div
    style="max-width: 32rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <ActivityFeed
      @events={{notificationActivity inbox.items}}
      @hasMore={{inbox.hasMore}}
      @onLoadOlder={{loadOlder}}
      @actorName={{name}}
    />
  </div>
</template>

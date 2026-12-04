// The connection badge when the device is offline, with three writes in the queue.
import { ConnectionBadge } from '@dovetail-ts/ember'
import Surface from './surface.gts'

export const story = { name: 'Dovetail/ConnectionBadge/Offline' }

export const template = <template>
  <Surface @title="The connection badge when the device is offline, with three writes in the queue">
    <ConnectionBadge @state="offline" @queued={{3}} />
  </Surface>
</template>

// The connection badge when the connection is open and nothing waits.
import { ConnectionBadge } from '@dovetail-ts/ember'
import Surface from './surface.gts'

export const story = { name: 'Dovetail/ConnectionBadge/Online' }

export const template = <template>
  <Surface @title="The connection badge when the connection is open and nothing waits">
    <ConnectionBadge @state="online" @queued={{0}} />
  </Surface>
</template>

// The connection badge while the first connection opens.
import { ConnectionBadge } from '@dovetail-ts/ember'
import Surface from './surface.gts'

export const story = { name: 'Dovetail/ConnectionBadge/Connecting' }

export const template = <template>
  <Surface @title="The connection badge while the first connection opens">
    <ConnectionBadge @state="connecting" @queued={{0}} />
  </Surface>
</template>

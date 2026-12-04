// The connection badge when the device is online and the server does not answer.
import { ConnectionBadge } from '@dovetail-ts/ember'
import Surface from './surface.gts'

export const story = { name: 'Dovetail/ConnectionBadge/Reconnecting' }

export const template = <template>
  <Surface @title="The connection badge when the device is online and the server does not answer">
    <ConnectionBadge @state="reconnecting" @queued={{1}} />
  </Surface>
</template>

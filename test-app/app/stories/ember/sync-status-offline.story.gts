// The sync status when the device is offline and three changes wait.
import { SyncStatus } from '@dovetail-ts/ember'
import Surface from './surface.gts'

export const story = { name: 'Dovetail/SyncStatus/Offline' }

export const template = <template>
  <Surface @title="The sync status when the device is offline and three changes wait">
    <SyncStatus @status="offline" @queued={{3}} />
  </Surface>
</template>

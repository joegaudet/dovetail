// The sync status while three changes go to the server.
import { SyncStatus } from '@dovetail-ts/ember'
import Surface from './surface.gts'

export const story = { name: 'Dovetail/SyncStatus/Syncing' }

export const template = <template>
  <Surface @title="The sync status while three changes go to the server">
    <SyncStatus @status="online" @queued={{3}} />
  </Surface>
</template>

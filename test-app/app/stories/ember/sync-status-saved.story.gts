// The sync status when the server has each change.
import { SyncStatus } from '@dovetail-ts/ember'
import Surface from './surface.gts'

export const story = { name: 'Dovetail/SyncStatus/Saved' }

export const template = <template>
  <Surface @title="The sync status when the server has each change">
    <SyncStatus @status="online" @queued={{0}} />
  </Surface>
</template>

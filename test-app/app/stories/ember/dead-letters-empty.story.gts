// The dead-letter list when the server accepted each change.
import { DeadLetters } from '@dovetail-ts/ember'
import Surface from './surface.gts'

const none: never[] = []

export const story = { name: 'Dovetail/DeadLetters/Empty' }

export const template = <template>
  <Surface @title="The dead-letter list when the server accepted each change">
    <DeadLetters @deadLetters={{none}} />
  </Surface>
</template>

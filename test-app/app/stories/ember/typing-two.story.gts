// The typing indicator with two people who type.
import { Typing } from '@dovetail-ts/ember'
import { room } from './fixtures.ts'
import Surface from './surface.gts'

const two = room({ typing: true }, { typing: true })

export const story = { name: 'Dovetail/Typing/Two people' }

export const template = <template>
  <Surface @title="The typing indicator with two people who type">
    <Typing @presence={{two}} />
  </Surface>
</template>

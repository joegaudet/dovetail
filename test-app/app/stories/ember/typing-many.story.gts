// The typing indicator with more than two people who type.
import { Typing } from '@dovetail-ts/ember'
import { room } from './fixtures.ts'
import Surface from './surface.gts'

const many = room({ typing: true }, { typing: true }, { typing: true }, { typing: true })

export const story = { name: 'Dovetail/Typing/Many people' }

export const template = <template>
  <Surface @title="The typing indicator with more than two people who type">
    <Typing @presence={{many}} />
  </Surface>
</template>

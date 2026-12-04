// The typing indicator with one person who types.
import { Typing } from '@dovetail-ts/ember'
import { room } from './fixtures.ts'
import Surface from './surface.gts'

const one = room({ typing: true }, {})

export const story = { name: 'Dovetail/Typing/One person' }

export const template = <template>
  <Surface @title="The typing indicator with one person who types">
    <Typing @presence={{one}} />
  </Surface>
</template>

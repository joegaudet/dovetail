// The typing indicator when nobody types. It stays in the page with no text, so a screen reader
// reads the next change.
import { Typing } from '@dovetail-ts/ember'
import { room } from './fixtures.ts'
import Surface from './surface.gts'

const quiet = room({}, {})

export const story = { name: 'Dovetail/Typing/Nobody' }

export const template = <template>
  <Surface @title="The typing indicator when nobody types: it shows no text">
    <Typing @presence={{quiet}} />
  </Surface>
</template>

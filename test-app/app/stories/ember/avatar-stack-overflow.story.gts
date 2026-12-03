// The avatar stack of a room with twelve users: it shows four, and a count of the others.
import { AvatarStack } from '@dovetail-ts/ember'
import { crowd } from './fixtures.ts'
import Surface from './surface.gts'

const twelve = crowd(11)

export const story = { name: 'Dovetail/AvatarStack/Overflow' }

export const template = <template>
  <Surface
    @title="The avatar stack of a room with twelve users: it shows four, and a count of the others"
  >
    <AvatarStack @presence={{twelve}} @max={{4}} />
  </Surface>
</template>

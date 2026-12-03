// The avatar stack of a room with no one in it, without the local user.
import { AvatarStack } from '@dovetail-ts/ember'
import { room } from './fixtures.ts'
import Surface from './surface.gts'

const empty = room()

export const story = { name: 'Dovetail/AvatarStack/Empty' }

export const template = <template>
  <Surface @title="The avatar stack of a room with no one in it, without the local user">
    <AvatarStack @presence={{empty}} @includeSelf={{false}} />
  </Surface>
</template>

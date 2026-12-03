// The avatar stack of a room with four users: one of them is away.
import { AvatarStack } from '@dovetail-ts/ember'
import { room } from './fixtures.ts'
import Surface from './surface.gts'

const users = room({}, { status: 'away' }, {})

export const story = { name: 'Dovetail/AvatarStack/Many users' }

export const template = <template>
  <Surface @title="The avatar stack of a room with four users: one of them is away">
    <AvatarStack @presence={{users}} />
  </Surface>
</template>

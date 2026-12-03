// The pointers of three peers over a board, each with the name and the color of the user.
import { LiveCursors } from '@dovetail-ts/ember'
import { room } from './fixtures.ts'
import Surface from './surface.gts'

const board = room(
  { pointer: { x: 0.2, y: 0.3 } },
  { pointer: { x: 0.6, y: 0.15 } },
  { pointer: { x: 0.45, y: 0.65 } },
)

export const story = { name: 'Dovetail/LiveCursors/Peers' }

export const template = <template>
  <Surface
    @title="The pointers of three peers over a board, each with the name and the color of the user"
  >
    <LiveCursors @presence={{board}}>
      <div
        style="block-size: 16rem; border: 1px dashed var(--border); border-radius: var(--radius); padding: 1rem; color: var(--muted-foreground); background: var(--background)"
      >
        A shared board
      </div>
    </LiveCursors>
  </Surface>
</template>

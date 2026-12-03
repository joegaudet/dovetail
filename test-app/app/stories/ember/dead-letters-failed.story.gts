// The dead-letter list with two writes that the server refused. Retry and Discard are actions.
import type { TOC } from '@ember/component/template-only'
import { DeadLetters } from '@dovetail-ts/ember'
import { createStoryActions } from '@jig-ts/ember'
import { deadLetters } from './fixtures.ts'
import Surface from './surface.gts'

export const story = {
  name: 'Dovetail/DeadLetters/Failed',
  actions: createStoryActions({
    onRetry: (id: string) => `retry ${id}`,
    onDiscard: (id: string) => `discard ${id}`,
  }),
}

export const template: TOC<{
  Args: { onRetry: (id: string) => unknown; onDiscard: (id: string) => unknown }
}> = <template>
  <Surface
    @title="The dead-letter list with two writes that the server refused. Retry and Discard are actions"
  >
    <DeadLetters @deadLetters={{deadLetters}} @onRetry={{@onRetry}} @onDiscard={{@onDiscard}} />
  </Surface>
</template>

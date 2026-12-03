// The inspector with no connection and no sync client.
import type { TOC } from '@ember/component/template-only'
import { DovetailInspector } from '@dovetail-ts/inspector'
import { empty } from './fixtures.ts'
import Surface from '../ember/surface.gts'

export const story = { name: 'Dovetail/Inspector/Empty' }

export const template: TOC<{ Args: object }> = <template>
  <Surface @title="The inspector with no connection and no sync client">
    <DovetailInspector @snapshot={{empty}} />
  </Surface>
</template>

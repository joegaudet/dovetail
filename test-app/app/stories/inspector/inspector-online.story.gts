// The inspector of an open connection, with two rooms, two peers and a synced document.
import type { TOC } from '@ember/component/template-only'
import { DovetailInspector } from '@dovetail-ts/inspector'
import { online } from './fixtures.ts'
import Surface from '../ember/surface.gts'

export const story = { name: 'Dovetail/Inspector/Online' }

export const template: TOC<{ Args: object }> = <template>
  <Surface
    @title="The inspector of an open connection, with two rooms, two peers and a synced document"
  >
    <DovetailInspector @snapshot={{online}} />
  </Surface>
</template>

// The inspector of an offline connection, with three queued writes and a refused write.
import type { TOC } from '@ember/component/template-only'
import { DovetailInspector } from '@dovetail-ts/inspector'
import { offline } from './fixtures.ts'
import Surface from '../ember/surface.gts'

export const story = { name: 'Dovetail/Inspector/Offline' }

export const template: TOC<{ Args: object }> = <template>
  <Surface
    @title="The inspector of an offline connection, with three queued writes and a refused write"
  >
    <DovetailInspector @snapshot={{offline}} />
  </Surface>
</template>

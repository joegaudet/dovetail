import type { TOC } from '@ember/component/template-only'
import TwoPanes from 'test-app/demo/two-panes'
import type { Demo } from 'test-app/demo/model'

const DemoTemplate: TOC<{ Args: { model: Demo } }> = <template>
  <h1 class="sr-only">The live demo of Dovetail</h1>
  <TwoPanes @demo={{@model}} />
</template>

export default DemoTemplate

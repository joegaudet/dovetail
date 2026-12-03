import type { TOC } from '@ember/component/template-only'

/** The frame of a Dovetail story: the theme background, and a title that says the state. */
const Surface: TOC<{ Args: { title: string }; Blocks: { default: [] } }> = <template>
  <section
    style="display: grid; gap: 0.75rem; padding: 1rem; background: var(--background); color: var(--foreground)"
  >
    <h2 style="margin: 0; font-size: 0.875rem; font-weight: 600">{{@title}}</h2>
    {{yield}}
  </section>
</template>

export default Surface

import { defineConfig } from 'vite'
import { extensions, classicEmberSupport, ember } from '@embroider/vite'
import { babel } from '@rollup/plugin-babel'
import { jig } from '@jig-ts/vite'

export default defineConfig({
  // The demo of the marketing page (`pnpm demo:build`) is served from ember-workbench.dev/dovetail/demo/.
  base: process.env.DOVETAIL_DEMO ? '/dovetail/demo/' : '/',
  plugins: [
    // The stories page: `pnpm start` serves it at /jig/, `pnpm build:jig` builds it to dist-jig.
    jig(),
    // `DOVETAIL_STORIES_BASE=/dovetail/stories/` gives the stories build an absolute base for
    // Pages. With no value, the build keeps the relative base of Jig (it runs from any folder).
    // It comes after jig(), whose config hook sets `base: './'`.
    process.env.DOVETAIL_STORIES_BASE && {
      name: 'dovetail:stories-base',
      config: () => ({ base: process.env.DOVETAIL_STORIES_BASE }),
    },
    classicEmberSupport(),
    ember(),
    babel({ babelHelpers: 'runtime', extensions }),
  ],
})

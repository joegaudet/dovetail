import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { defineConfig } from 'vitest/config'
import { babel } from '@rollup/plugin-babel'
import { buildMacros } from '@embroider/macros/babel'
import { harnessedDecorators } from '@harnessed-ts/core/vite'

// Vitest runs the unit tests of every package (`packages/*/tests/**/*.test.ts`). Render tests
// run in QUnit, in `test-app`. Add a `// @vitest-environment jsdom` line to a test file that
// needs a DOM.
const root = import.meta.dirname

/** The Ember addons. Their decorators are the Ember ones (`@tracked`), not the TC39 ones. */
const ADDONS = ['ember', 'notifications', 'inspector']

// The Glimmer modules come from the ember-source build, so `@tracked` works headless in Node.
const require = createRequire(join(root, 'packages/ember/package.json'))
const ember = join(dirname(require.resolve('ember-source/package.json')), 'dist/dev/packages')
// The WarpDrive build config, as an app sets it in its build (`setConfig` of WarpDrive).
const warpDrive = createRequire(join(root, 'packages/warp-drive/package.json'))
const { setConfig } = (await import(
  pathToFileURL(warpDrive.resolve('@warp-drive/core/build-config')).href
)) as { setConfig(macros: unknown, options: { compatWith: string }): void }
// `isDevelopingApp()` and the other macros act as in a development build.
const macros = buildMacros({
  dir: root,
  configure: config => {
    config.enablePackageDevelopment(root)
    setConfig(config, { compatWith: '5.8' })
  },
})

export default defineConfig({
  resolve: {
    alias: [
      // A test imports the source of the other plain packages, not their build.
      {
        find: new RegExp(`^@dovetail-ts/(?!(?:${ADDONS.join('|')})$)([\\w-]+)$`),
        replacement: `${root}/packages/$1/src/index.ts`,
      },
      {
        find: /^@dovetail-ts\/([\w-]+)\/([\w-]+)$/,
        replacement: `${root}/packages/$1/src/$2.ts`,
      },
      {
        find: /^@glimmer\/tracking\/primitives\/cache$/,
        replacement: `${ember}/@glimmer/tracking/primitives/cache/index.js`,
      },
      { find: /^@glimmer\/tracking$/, replacement: `${ember}/@glimmer/tracking/index.js` },
      { find: /^@glimmer\/validator$/, replacement: `${ember}/@glimmer/validator/index.js` },
      { find: /^@ember\/destroyable$/, replacement: `${ember}/@ember/destroyable/index.js` },
      // WarpDrive imports `deprecate` from `@ember/debug`.
      { find: /^@ember\/debug$/, replacement: `${ember}/@ember/debug/index.js` },
    ],
  },
  plugins: [
    // TC39 decorators and `accessor` fields (the Harnessed harnesses) in the plain packages.
    harnessedDecorators({
      include: new RegExp(`/packages/(?!(?:${ADDONS.join('|')})/)[\\w-]+/.*\\.ts$`),
    }),
    // The same decorator transform as the addon build, so `@tracked` works the same way.
    // `enforce: 'pre'` runs Babel before the TypeScript transform of Vite.
    {
      ...babel({
        babelHelpers: 'bundled',
        extensions: ['.ts'],
        include: ADDONS.map(name => `packages/${name}/**`),
        plugins: [
          [
            '@babel/plugin-transform-typescript',
            { allowDeclareFields: true, onlyRemoveTypeImports: true },
          ],
          ['module:decorator-transforms', { runtime: { import: 'decorator-transforms/runtime' } }],
          ...macros.babelMacros,
        ],
      }),
      enforce: 'pre',
    },
    // WarpDrive reads its build flags with the macros, which only a build compiles away. The
    // tests with a real WarpDrive store load it through Vite, so the macros compile here too.
    {
      ...babel({
        babelHelpers: 'bundled',
        extensions: ['.js'],
        include: [/\/node_modules\/@warp-drive\//],
        plugins: [...macros.babelMacros],
      }),
      enforce: 'pre',
    },
  ],
  test: {
    include: ['packages/*/tests/**/*.test.ts'],
    // Node would load WarpDrive itself (and its `@ember/debug` import) without the macros.
    server: { deps: { inline: [/@warp-drive\//, /@millwork-ts\/warp-drive/] } },
  },
})

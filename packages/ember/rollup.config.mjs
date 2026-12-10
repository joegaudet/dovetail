import { babel } from '@rollup/plugin-babel'
import { Addon } from '@embroider/addon-dev/rollup'

const addon = new Addon({ srcDir: 'src', destDir: 'dist' })

export default {
  output: addon.output(),
  plugins: [
    addon.publicEntrypoints([
      'index.js',
      'editor.js',
      'messages.js',
      'components/**/*.js',
      'services/**/*.js',
      'helpers/**/*.js',
    ]),
    // `<Dovetail::AvatarStack>`, and the `dovetail` service resolve in the host app.
    addon.appReexports(['components/**/*.js', 'services/**/*.js']),
    addon.dependencies(),
    // The CSS of the editor carets: the app bundler loads it with the editor.
    addon.keepAssets(['**/*.css']),
    babel({ extensions: ['.js', '.gjs', '.ts', '.gts'], babelHelpers: 'bundled' }),
    addon.gjs(),
    addon.declarations(
      'declarations',
      'ember-tsc --declaration --emitDeclarationOnly --noEmit false',
    ),
    addon.clean(),
  ],
}

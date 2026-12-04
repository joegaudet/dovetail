#!/usr/bin/env node
// `pnpm site:css`: copies the Joinery CSS into docs/site/joinery/, where the landing page
// (docs/site/index.html) loads it. The page is styled with what an app imports: tokens.css and
// joinery.css of `@ember-joinery/ember`, the same tokens that a Dovetail component reads. The copies
// are not in git; pages.yml runs this script (through `pnpm site:build`).
//
//   pnpm site:css

import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Where the copies go, relative to the repository. The page links them by these paths. */
export const SITE_CSS_DIR = 'docs/site/joinery'

/** The files that the page loads. */
export const SITE_CSS_FILES = ['tokens.css', 'joinery.css']

/** The folder of the Joinery CSS, through the exports of the package that test-app installs. */
export function joineryCssDir(root = repoRoot) {
  const require = createRequire(join(root, 'test-app', 'package.json'))
  return dirname(require.resolve('@ember-joinery/ember/tokens.css'))
}

/** Copies the files into `SITE_CSS_DIR`, and replaces what was there. Returns their paths. */
export function copySiteCss(root = repoRoot, source = joineryCssDir(root)) {
  for (const file of SITE_CSS_FILES) {
    if (!existsSync(join(source, file))) {
      throw new Error(`${file} is missing in ${source}; run \`pnpm install\` first`)
    }
  }
  const out = join(root, SITE_CSS_DIR)
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  for (const file of SITE_CSS_FILES) copyFileSync(join(source, file), join(out, file))
  return SITE_CSS_FILES.map(file => `${SITE_CSS_DIR}/${file}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    for (const file of copySiteCss()) console.log(file)
  } catch (error) {
    console.error(`site-css: ${error.message}`)
    process.exitCode = 1
  }
}

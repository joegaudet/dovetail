// Checks on `pnpm build`. The root build writes the declarations of all the TypeScript packages
// in one tsc process. Then each package runs `tsc --build` without --force: it finds its
// declarations and those of its references up to date, and writes nothing.
//
// With --force in each package, `pnpm build` ran up to four packages at a time. Each one wrote
// the declarations of the packages that it references (crdt, for eight packages) while another
// package read them. One Pages build failed in crdt-loro with TS7006 for this reason.
// Run with `node --test scripts/*.test.mjs`.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

const root = new URL('..', import.meta.url).pathname
const json = path => JSON.parse(readFileSync(join(root, path), 'utf8'))
// The plain TypeScript packages: tsc writes their declarations, and tsup writes their JavaScript.
const plain = readdirSync(join(root, 'packages')).filter(name =>
  existsSync(join(root, 'packages', name, 'tsup.config.ts')),
)

test('the root build writes all the declarations in one tsc process, then builds each package', () => {
  assert.match(json('package.json').scripts.build, /^tsc --build --force && pnpm -r /)
})

test('the root tsconfig references each plain TypeScript package', () => {
  const references = json('tsconfig.json').references.map(({ path }) => path.replace(/^\.\//, ''))
  const missing = plain.map(name => `packages/${name}`).filter(path => !references.includes(path))
  assert.ok(plain.length > 0)
  assert.deepEqual(missing, [])
})

test('a package build does not force tsc, so it writes no declarations of another package', () => {
  const wrong = plain.filter(
    name => json(`packages/${name}/package.json`).scripts.build !== 'tsc --build && tsup',
  )
  assert.deepEqual(wrong, [])
})

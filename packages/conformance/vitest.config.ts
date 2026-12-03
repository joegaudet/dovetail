import { join } from 'node:path'
import { defineConfig } from 'vitest/config'
import root from '../../vitest.config.ts'

// `pnpm conformance`: the suite in `suite/`, with the aliases and plugins of the root config.
export default defineConfig({
  ...root,
  root: join(import.meta.dirname, '../..'),
  test: { ...root.test, include: ['packages/conformance/suite/**/*.test.ts'] },
})

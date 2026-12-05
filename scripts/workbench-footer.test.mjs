// The site and the guide show the shared Ember Workbench footer. Its source is
// workbench-footer.json; `node scripts/workbench-footer/footer.mjs` writes it.
// Run with `node --test scripts/*.test.mjs`.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

describe('Ember Workbench footer', () => {
  it('is current on each page', async () => {
    const { check } = await import('./workbench-footer/footer.mjs')
    assert.deepEqual(check(ROOT), [])
  })
})

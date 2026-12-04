import { expect, it } from 'vitest'
import { PACKAGE_NAME, kinds } from '../src/index.ts'

it('exports its package name', () => {
  expect(PACKAGE_NAME).toBe('@dovetail-ts/neon')
})

// Neon Realtime is in beta and its transport is not stable yet (ADR 0017). The adapter waits.
it('supports no kind yet', () => {
  expect(kinds).toEqual([])
})

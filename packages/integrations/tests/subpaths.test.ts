import { expect, it } from 'vitest'
import { ENTRY as lattice } from '../src/lattice.ts'

it('has one entry point for each Workbench binding', () => {
  expect([lattice]).toEqual(['@dovetail-ts/integrations/lattice'])
})

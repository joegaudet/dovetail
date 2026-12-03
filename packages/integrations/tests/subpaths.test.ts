import { expect, it } from 'vitest'
import { ENTRY as lattice } from '../src/lattice.ts'
import { ENTRY as millwork } from '../src/millwork.ts'

it('has one entry point for each Workbench binding', () => {
  expect([millwork, lattice]).toEqual([
    '@dovetail-ts/integrations/millwork',
    '@dovetail-ts/integrations/lattice',
  ])
})

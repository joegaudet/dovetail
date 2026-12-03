import { expect, it } from 'vitest'
import { ENTRY as benchdog } from '../src/benchdog.ts'
import { ENTRY as lattice } from '../src/lattice.ts'
import { ENTRY as millwork } from '../src/millwork.ts'
import { ENTRY as switchyard } from '../src/switchyard.ts'

it('has one entry point for each Workbench binding', () => {
  expect([switchyard, millwork, benchdog, lattice]).toEqual([
    '@dovetail-ts/integrations/switchyard',
    '@dovetail-ts/integrations/millwork',
    '@dovetail-ts/integrations/benchdog',
    '@dovetail-ts/integrations/lattice',
  ])
})

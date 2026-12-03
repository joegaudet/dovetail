import { describe, expect, it } from 'vitest'
import { backoffDelay } from '../src/index.ts'

describe('backoffDelay', () => {
  it('doubles the delay for each attempt, up to the maximum', () => {
    const top = (attempt: number) => backoffDelay(attempt, { base: 100, max: 1000 }, () => 1)
    expect([0, 1, 2, 3, 4, 5].map(top)).toEqual([100, 200, 400, 800, 1000, 1000])
  })

  it('adds jitter: the delay is between half and all of the step', () => {
    expect(backoffDelay(2, { base: 100, max: 1000 }, () => 0)).toBe(200)
    expect(backoffDelay(2, { base: 100, max: 1000 }, () => 0.5)).toBe(300)
  })

  it('has defaults of 500 ms and 30 s', () => {
    expect(backoffDelay(0, {}, () => 1)).toBe(500)
    expect(backoffDelay(20, {}, () => 1)).toBe(30_000)
  })
})

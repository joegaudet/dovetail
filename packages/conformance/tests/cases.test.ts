import { describe, expect, it } from 'vitest'
import { conformanceCases } from '../src/index.ts'

describe('conformanceCases', () => {
  const cases = conformanceCases()

  it('gives each case a unique id and at least one step', () => {
    expect(cases.length).toBeGreaterThan(0)
    expect(new Set(cases.map(c => c.id)).size).toBe(cases.length)
    for (const c of cases) expect(c.steps.length, c.id).toBeGreaterThan(0)
  })

  it('covers the parts of ADR 0001', () => {
    const ids = cases.map(c => c.id)
    for (const id of [
      'hello-welcome',
      'hello-unsupported-version',
      'invalid-message',
      'join-ack',
      'leave-ack',
      'ping-pong',
      'write-not-joined',
      'awareness-relay',
      'doc-update-relay',
    ]) {
      expect(ids).toContain(id)
    }
  })

  it('gives a new list each time, so a runner can change its copy', () => {
    expect(conformanceCases()).not.toBe(cases)
    expect(conformanceCases()).toEqual(cases)
  })
})

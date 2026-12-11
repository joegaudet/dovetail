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
      'hello-first',
      'hello-user',
      'auth-reject',
      'join-forbidden',
      'join-other-user-room',
      'write-ack-feed',
      'write-reject',
      'write-delete-feed',
      'doc-sync-empty',
      'doc-sync-stored',
      'doc-sync-step-2-relay',
      'awareness-not-joined',
      'awareness-leave',
      'awareness-close',
      'notify',
      'notification-mark-read',
    ]) {
      expect(ids).toContain(id)
    }
  })

  it('covers the trace context of ADR 0029', () => {
    const ids = cases.map(c => c.id)
    expect(ids).toContain('trace-context')
    expect(ids).toContain('parse-trace-context')
  })

  it('gives each case its own rooms, so the cases do not share state on one server', () => {
    const owners = new Map<string, string>()
    for (const c of cases) {
      for (const step of c.steps) {
        const room = 'send' in step && 'room' in step.send ? step.send.room : undefined
        if (!room || room.startsWith('user:') || room === 'conformance:forbidden') continue
        expect(owners.get(room) ?? c.id, room).toBe(c.id)
        owners.set(room, c.id)
      }
    }
  })

  it('gives a new list each time, so a runner can change its copy', () => {
    expect(conformanceCases()).not.toBe(cases)
    expect(conformanceCases()).toEqual(cases)
  })
})

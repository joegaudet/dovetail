import { describe, expect, it } from 'vitest'
import { matches, runCase } from '../src/index.ts'
import type { ConformanceCase, WireClient } from '../src/index.ts'

describe('matches', () => {
  it('takes the fields of the expected value, and more', () => {
    expect(matches({ a: 1, b: { c: 2, d: 3 } }, { b: { c: 2 } })).toBe(true)
    expect(matches({ a: 1 }, { a: 2 })).toBe(false)
    expect(matches({ a: null }, { a: null })).toBe(true)
    expect(matches({}, { a: null })).toBe(false)
  })

  it('needs arrays of the same length, item by item', () => {
    expect(matches({ ops: [{ op: 'upsert', x: 1 }] }, { ops: [{ op: 'upsert' }] })).toBe(true)
    expect(matches({ ops: [{ op: 'upsert' }, {}] }, { ops: [{ op: 'upsert' }] })).toBe(false)
  })
})

/** A wire that answers each frame with the frames of `reply`. */
function echoWire(reply: (text: string) => unknown[]): WireClient & { closed: boolean } {
  const queue: unknown[] = []
  return {
    closed: false,
    sendText(text) {
      queue.push(...reply(text))
    },
    async next() {
      if (queue.length === 0) throw new Error('no message')
      return queue.shift()
    },
    close() {
      this.closed = true
    },
  }
}

describe('runCase', () => {
  const ping: ConformanceCase = {
    id: 'ping',
    title: 'ping',
    steps: [{ send: { type: 'ping', id: 'p1' } }, { expect: { type: 'pong', ref: 'p1' } }],
  }

  it('passes when each expected message arrives', async () => {
    const wire = echoWire(() => [{ type: 'pong', ref: 'p1' }])
    await runCase(ping, async () => wire)
    expect(wire.closed).toBe(true)
  })

  it('fails with the step and the message that arrived', async () => {
    await expect(
      runCase(ping, async () => echoWire(() => [{ type: 'pong', ref: 'p2' }])),
    ).rejects.toThrow(/step 2.*"ref":"p2"/)
  })

  it('opens one wire for each client, and closes a wire on a close step', async () => {
    const wires: (WireClient & { closed: boolean })[] = []
    await runCase(
      {
        id: 'two',
        title: 'two',
        steps: [
          { client: 'b', close: true },
          { client: 'a', close: true },
        ],
      },
      async () => {
        const wire = echoWire(() => [])
        wires.push(wire)
        return wire
      },
    )
    expect(wires.map(w => w.closed)).toEqual([true, true])
  })

  it('fails when the message has a field of `absent`', async () => {
    const c: ConformanceCase = {
      id: 'absent',
      title: 'absent',
      steps: [
        { send: { type: 'ping', id: 'p1' } },
        { expect: { type: 'pong', ref: 'p1' }, absent: ['traceparent'] },
      ],
    }
    await runCase(c, async () => echoWire(() => [{ type: 'pong', ref: 'p1' }]))
    await expect(
      runCase(c, async () => echoWire(() => [{ type: 'pong', ref: 'p1', traceparent: 'x' }])),
    ).rejects.toThrow(/absent: step 2 \(client a\): expected no traceparent/)
  })
})

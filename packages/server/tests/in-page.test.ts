import { describe, expect, it } from 'vitest'
import type { CloseInfo, ServerMessage } from '@dovetail-ts/protocol'
import { FakeClock } from '../../test-support/src/index.ts'
import { inPageServer } from '../src/browser.ts'

/** Runs the promise jobs and the due timers of `clock`. */
async function settle(clock: FakeClock): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve()
    clock.tick(0)
  }
}

describe('inPageServer', () => {
  it('connects a client transport to a real server core', async () => {
    const clock = new FakeClock()
    const page = inPageServer({ clock })
    const transport = page.connect()
    const received: ServerMessage[] = []
    transport.onMessage(message => received.push(message))
    await transport.open()
    expect(transport.isOpen).toBe(true)
    transport.send({ type: 'hello', versions: [1] })
    await settle(clock)
    expect(received.map(m => m.type)).toEqual(['welcome'])
    page.server.close()
  })

  it('refuses to open offline, and closes the open transports when it goes offline', async () => {
    const clock = new FakeClock()
    const page = inPageServer({ clock })
    const open = page.connect()
    const closes: CloseInfo[] = []
    open.onClose(info => closes.push(info))
    await open.open()
    page.network.set('offline')
    expect(page.network.isOnline).toBe(false)
    expect(open.isOpen).toBe(false)
    expect(closes).toEqual([{ code: 1006, reason: 'offline', wasClean: false }])
    await expect(page.connect().open()).rejects.toThrow(/offline/)
    page.network.set('online')
    await expect(page.connect().open()).resolves.toBeUndefined()
    page.server.close()
  })

  it('tells the network listeners about each change', () => {
    const page = inPageServer()
    let calls = 0
    const stop = page.network.subscribe(() => calls++)
    page.network.set('offline')
    page.network.set('offline')
    page.network.set('online')
    stop()
    page.network.set('offline')
    expect(calls).toBe(2)
    page.server.close()
  })
})

import { describe, expect, it } from 'vitest'
import type { CloseInfo, ServerMessage } from '@dovetail-ts/protocol'
import { CableTransport } from '../src/index.ts'
import type { CableConsumer, CableMixin } from '../src/index.ts'

/** A consumer of ActionCable in memory: the test plays the channel. */
function fakeConsumer() {
  const sent: unknown[] = []
  let mixin: CableMixin | undefined
  let params: Record<string, unknown> | undefined
  const state = { unsubscribed: false, disconnected: false }
  const consumer: CableConsumer = {
    subscriptions: {
      create(p, m) {
        params = p
        mixin = m
        return {
          send: data => (sent.push(data), true),
          unsubscribe: () => void (state.unsubscribed = true),
        }
      },
    },
    disconnect: () => void (state.disconnected = true),
  }
  return {
    consumer,
    sent,
    state,
    params: () => params,
    channel: () => mixin as CableMixin,
  }
}

describe('CableTransport', () => {
  it('subscribes to the Dovetail channel and opens on the confirmation', async () => {
    const fake = fakeConsumer()
    const transport = new CableTransport({ consumer: fake.consumer, params: { app: 'demo' } })
    const opening = transport.open()
    expect(fake.params()).toEqual({ channel: 'Dovetail::Channel', app: 'demo' })
    expect(transport.isOpen).toBe(false)
    fake.channel().connected?.()
    await opening
    expect(transport.isOpen).toBe(true)
  })

  it('sends each frame as the string field `frame`, and parses the frames that arrive', async () => {
    const fake = fakeConsumer()
    const transport = new CableTransport({ consumer: fake.consumer })
    const opening = transport.open()
    fake.channel().connected?.()
    await opening
    transport.send({ type: 'ping', id: 'p1' })
    transport.send({ type: 'ping', id: 'p2' })
    // The number lets the channel run the frames in order: ActionCable runs them on a pool.
    expect(fake.sent).toEqual([
      { frame: '{"type":"ping","id":"p1"}', seq: 1 },
      { frame: '{"type":"ping","id":"p2"}', seq: 2 },
    ])
    const got: ServerMessage[] = []
    transport.onMessage(m => got.push(m))
    fake.channel().received?.({ frame: '{"type":"pong","ref":"p1"}' })
    expect(got).toEqual([{ type: 'pong', ref: 'p1' }])
  })

  it('closes with 1007 on a frame that is not valid, and unsubscribes', async () => {
    const fake = fakeConsumer()
    const transport = new CableTransport({ consumer: fake.consumer })
    const opening = transport.open()
    fake.channel().connected?.()
    await opening
    const closed = new Promise<CloseInfo>(resolve => transport.onClose(resolve))
    fake.channel().received?.({ frame: '{"type":"pong"}' })
    expect(await closed).toMatchObject({ code: 1007 })
    expect(fake.state.unsubscribed).toBe(true)
    expect(fake.state.disconnected).toBe(false)
  })

  it('rejects open when the channel rejects the subscription', async () => {
    const fake = fakeConsumer()
    const transport = new CableTransport({ consumer: fake.consumer })
    const opening = transport.open()
    fake.channel().rejected?.()
    await expect(opening).rejects.toThrow(/rejected/)
  })

  it('closes on a disconnect, so ActionCable does not join again by itself', async () => {
    const fake = fakeConsumer()
    const transport = new CableTransport({ consumer: fake.consumer })
    const opening = transport.open()
    fake.channel().connected?.()
    await opening
    const closed = new Promise<CloseInfo>(resolve => transport.onClose(resolve))
    fake.channel().disconnected?.()
    expect(await closed).toMatchObject({ code: 1006, wasClean: false })
    expect(fake.state.unsubscribed).toBe(true)
    expect(() => transport.send({ type: 'ping', id: 'p' })).toThrow(/not open/)
  })
})

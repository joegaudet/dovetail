import { describe, expect, it } from 'vitest'
import type {
  ClientMessage,
  CloseInfo,
  ServerMessage,
  ServerTransport,
} from '@dovetail-ts/protocol'
import { FakeClock, FakeHub, NetworkSwitch } from '../src/index.ts'

/** A hub on a fake clock, with each server end it gets and the messages the server ends get. */
function setup(options: { latency?: number; seed?: number; dropRate?: number } = {}) {
  const clock = new FakeClock()
  const network = new NetworkSwitch(options)
  const hub = new FakeHub({ clock, network })
  const peers: ServerTransport[] = []
  const received: ClientMessage[] = []
  hub.onConnection(peer => {
    peers.push(peer)
    peer.onMessage(message => received.push(message))
  })
  return { clock, network, hub, peers, received }
}

const hello: ClientMessage = { type: 'hello', versions: [1] }
const welcome: ServerMessage = { type: 'welcome', version: 1, session: 's1' }

describe('FakeHub', () => {
  it('connects a client to a new server end', async () => {
    const { hub, peers } = setup()
    const client = hub.connect()
    expect(client.isOpen).toBe(false)
    await client.open()
    expect(client.isOpen).toBe(true)
    expect(peers).toHaveLength(1)
    expect(peers[0]?.isOpen).toBe(true)
    expect(hub.connections).toBe(1)
  })

  it('moves messages both ways, as copies, after the clock moves', async () => {
    const { clock, hub, peers, received } = setup()
    const client = hub.connect()
    const got: ServerMessage[] = []
    client.onMessage(message => got.push(message))
    await client.open()
    client.send(hello)
    expect(received).toEqual([])
    clock.tick(0)
    expect(received).toEqual([hello])
    expect(received[0]).not.toBe(hello)
    peers[0]?.send(welcome)
    clock.tick(0)
    expect(got).toEqual([welcome])
  })

  it('keeps the order of the messages', async () => {
    const { clock, hub, received } = setup()
    const client = hub.connect()
    await client.open()
    for (const id of ['a', 'b', 'c']) client.send({ type: 'ping', id })
    clock.tick(0)
    expect(received.map(m => (m.type === 'ping' ? m.id : ''))).toEqual(['a', 'b', 'c'])
  })

  it('connects many clients, as the two panes of the demo do', async () => {
    const { hub, peers } = setup()
    await hub.connect().open()
    await hub.connect().open()
    expect(peers).toHaveLength(2)
    expect(hub.connections).toBe(2)
  })

  it('refuses to send before open and after close', async () => {
    const { hub } = setup()
    const client = hub.connect()
    expect(() => client.send(hello)).toThrow(/not open/)
    await client.open()
    client.close()
    expect(() => client.send(hello)).toThrow(/not open/)
  })

  it('closes both ends cleanly when one end closes', async () => {
    const { hub, peers } = setup()
    const client = hub.connect()
    const closes: CloseInfo[] = []
    client.onClose(info => closes.push(info))
    await client.open()
    peers[0]?.onClose(info => closes.push(info))
    client.close(1000, 'bye')
    expect(closes).toEqual([
      { code: 1000, reason: 'bye', wasClean: true },
      { code: 1000, reason: 'bye', wasClean: true },
    ])
    expect(hub.connections).toBe(0)
  })

  it('closes the connection with 1007 when a message is not valid', async () => {
    const { clock, hub, peers } = setup()
    const client = hub.connect()
    const closes: CloseInfo[] = []
    client.onClose(info => closes.push(info))
    await client.open()
    // A server bug: a join is not a server message.
    peers[0]?.send({ type: 'join', id: 'r1', room: 'a' } as unknown as ServerMessage)
    clock.tick(0)
    expect(closes).toEqual([
      { code: 1007, reason: 'type is not a server message type', wasClean: false },
    ])
  })

  describe('with the network switch', () => {
    it('cannot open when the network is offline', async () => {
      const { hub, network } = setup()
      network.set('offline')
      await expect(hub.connect().open()).rejects.toThrow(/offline/)
    })

    it('drops each connection, and the messages on the way, when the network goes offline', async () => {
      const { clock, hub, network, received } = setup()
      const client = hub.connect()
      const closes: CloseInfo[] = []
      client.onClose(info => closes.push(info))
      await client.open()
      client.send(hello)
      network.set('offline')
      clock.tick(0)
      expect(received).toEqual([])
      expect(closes).toEqual([{ code: 1006, reason: 'offline', wasClean: false }])
      expect(client.isOpen).toBe(false)
    })

    it('delays each message by the latency when the network is slow', async () => {
      const { clock, hub, network, received } = setup({ latency: 300 })
      network.set('slow')
      const client = hub.connect()
      await client.open()
      client.send(hello)
      clock.tick(299)
      expect(received).toEqual([])
      clock.tick(1)
      expect(received).toEqual([hello])
    })

    it('drops connections now and then when the network is flaky', async () => {
      const { clock, hub, network } = setup({ seed: 3, dropRate: 0.5 })
      network.set('flaky')
      let drops = 0
      for (let i = 0; i < 20; i++) {
        const client = hub.connect()
        client.onClose(info => (drops += info.code === 1006 ? 1 : 0))
        await client.open()
        client.send(hello)
        clock.tick(0)
      }
      expect(drops).toBeGreaterThan(3)
      expect(drops).toBeLessThan(17)
    })
  })
})

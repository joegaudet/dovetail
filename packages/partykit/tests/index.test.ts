import { afterEach, describe, expect, it, vi } from 'vitest'
import { loroEngine } from '@dovetail-ts/crdt-loro'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { ServerMessage } from '@dovetail-ts/protocol'
import {
  EngineError,
  PACKAGE_NAME,
  PartySocketTransport,
  kinds,
  partykitSync,
} from '../src/index.ts'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

it('exports its package name', () => {
  expect(PACKAGE_NAME).toBe('@dovetail-ts/partykit')
})

it('supports the store feed, doc sync and presence', () => {
  expect(kinds).toEqual(['StoreFeed', 'DocSync', 'Presence'])
})

describe('partykitSync', () => {
  it('refuses a document of an engine that is not Yjs (ADR 0002)', () => {
    const handle = loroEngine().create()
    cleanups.push(() => handle.destroy())
    const make = () => partykitSync(handle, { host: '127.0.0.1:1999', room: 'r', connect: false })
    expect(make).toThrow(EngineError)
    expect(make).toThrow(
      'The PartyKit adapter supports the Yjs engine only. This document uses the "loro" engine.',
    )
  })

  it('gives the Yjs document and its awareness to the provider', () => {
    const handle = yjsEngine().create()
    cleanups.push(() => handle.destroy())
    const provider = partykitSync(handle, { host: '127.0.0.1:1999', room: 'r', connect: false })
    cleanups.push(() => provider.destroy())
    expect(provider.doc).toBe(handle.doc)
    expect(provider.awareness).toBe(handle.yAwareness)
    expect(provider.roomname).toBe('r')
  })

  it('keeps the handle and its awareness usable after destroy', () => {
    const handle = yjsEngine().create()
    cleanups.push(() => handle.destroy())
    const provider = partykitSync(handle, { host: '127.0.0.1:1999', room: 'r', connect: false })
    provider.destroy()
    handle.awareness.setLocalState({ user: 'ann' })
    expect(handle.awareness.getLocalState()).toEqual({ user: 'ann' })
    handle.map('notes').set('title', 'Still here')
    expect(handle.map('notes').get('title')).toBe('Still here')
  })
})

/** A WebSocket that the test drives. PartySocket makes one for each attempt. */
class FakeSocket extends EventTarget {
  static all: FakeSocket[] = []
  readonly CONNECTING = 0
  readonly OPEN = 1
  readyState = 0
  binaryType = 'blob'
  sent: string[] = []
  closedWith: [number | undefined, string | undefined] | undefined
  constructor(readonly url: string) {
    super()
    FakeSocket.all.push(this)
  }
  send(data: string): void {
    this.sent.push(data)
  }
  close(code?: number, reason?: string): void {
    this.closedWith = [code, reason]
    this.readyState = 3
  }
  serverOpen(): void {
    this.readyState = 1
    this.dispatchEvent(new Event('open'))
  }
  serverSend(data: string): void {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }
  serverClose(code: number, reason: string): void {
    this.readyState = 3
    this.dispatchEvent(new CloseEvent('close', { code, reason, wasClean: true }))
  }
}

async function openTransport(): Promise<{ transport: PartySocketTransport; socket: FakeSocket }> {
  FakeSocket.all = []
  const transport = new PartySocketTransport({
    host: 'party.example.com',
    room: 'notes',
    party: 'dovetail',
    WebSocket: FakeSocket,
  })
  cleanups.push(() => transport.close())
  const opened = transport.open()
  await until(() => FakeSocket.all.length === 1)
  const socket = FakeSocket.all[0]!
  socket.serverOpen()
  await opened
  return { transport, socket }
}

describe('PartySocketTransport', () => {
  it('opens a socket on the room URL of the party', async () => {
    const { transport, socket } = await openTransport()
    expect(transport.isOpen).toBe(true)
    expect(new URL(socket.url).pathname).toBe('/parties/dovetail/notes')
  })

  it('sends each message as one JSON frame', async () => {
    const { transport, socket } = await openTransport()
    transport.send({ type: 'join', id: 'j1', room: 'notes' })
    expect(socket.sent.map(frame => JSON.parse(frame) as unknown)).toEqual([
      { type: 'join', id: 'j1', room: 'notes' },
    ])
  })

  it('gives each valid server message to the listeners', async () => {
    const { transport, socket } = await openTransport()
    const messages: ServerMessage[] = []
    transport.onMessage(message => messages.push(message))
    socket.serverSend(JSON.stringify({ type: 'ack', ref: 'j1' }))
    expect(messages).toEqual([{ type: 'ack', ref: 'j1' }])
  })

  it('closes with 1007 on a frame that is not valid', async () => {
    const { transport, socket } = await openTransport()
    const closes: number[] = []
    transport.onClose(info => closes.push(info.code))
    socket.serverSend(JSON.stringify({ type: 'join', id: 'j1', room: 'notes' }))
    expect(closes).toEqual([1007])
    expect(socket.closedWith?.[0]).toBe(4007)
    expect(transport.isOpen).toBe(false)
  })

  it('does not reconnect after the server closes: Connection makes a new transport', async () => {
    vi.useFakeTimers()
    cleanups.push(() => vi.useRealTimers())
    const { transport, socket } = await openTransport()
    const closes: number[] = []
    transport.onClose(info => closes.push(info.code))
    // After 5 s of uptime, PartySocket resets its retry count.
    await vi.advanceTimersByTimeAsync(10_000)
    socket.serverClose(1011, 'restart')
    await vi.advanceTimersByTimeAsync(120_000)
    expect(closes).toEqual([1011])
    expect(FakeSocket.all).toHaveLength(1)
  })

  it('closes a socket that is still opening, and rejects the open', async () => {
    FakeSocket.all = []
    const transport = new PartySocketTransport({
      host: 'party.example.com',
      room: 'notes',
      party: 'dovetail',
      WebSocket: FakeSocket,
    })
    const opened = transport.open()
    await until(() => FakeSocket.all.length === 1)
    const socket = FakeSocket.all[0]!
    transport.close()
    await expect(opened).rejects.toThrow(/closed while it opened/)
    expect(socket.closedWith).toBeDefined()
    socket.serverOpen()
    expect(transport.isOpen).toBe(false)
  })

  it('rejects the open when it closes before PartySocket makes a socket', async () => {
    FakeSocket.all = []
    const transport = new PartySocketTransport({
      host: 'party.example.com',
      room: 'notes',
      party: 'dovetail',
      WebSocket: FakeSocket,
    })
    const opened = transport.open()
    transport.close()
    await expect(opened).rejects.toThrow(/closed while it opened/)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(FakeSocket.all).toHaveLength(0)
  })

  it('opens only once', async () => {
    const { transport } = await openTransport()
    await expect(transport.open()).rejects.toThrow('PartySocketTransport: open only once')
  })
})

// The live test runs only when PARTYKIT_HOST names a PartyKit or PartyServer host with a
// y-partykit party, as `127.0.0.1:1999`. The default gate does not set it.
const LIVE_HOST = process.env['PARTYKIT_HOST']
if (LIVE_HOST) {
  describe('live: a y-partykit party', () => {
    it('syncs a change and a presence state between two clients', async () => {
      const room = `dovetail-${Date.now()}`
      const [ann, bob] = [yjsEngine().create(), yjsEngine().create()]
      cleanups.push(
        () => ann.destroy(),
        () => bob.destroy(),
      )
      for (const handle of [ann, bob]) {
        const provider = partykitSync(handle, { host: LIVE_HOST, room })
        cleanups.push(() => provider.destroy())
      }
      ann.map('notes').set('title', 'Live')
      ann.awareness.setLocalState({ user: 'ann' })
      await until(() => bob.map('notes').get('title') === 'Live', 15_000)
      await until(
        () => [...bob.awareness.getStates().values()].some(state => state['user'] === 'ann'),
        15_000,
      )
    }, 20_000)
  })
}

async function until(check: () => boolean, ms = 1000): Promise<void> {
  for (let waited = 0; waited < ms && !check(); waited += 10) {
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(10)
    else await new Promise(resolve => setTimeout(resolve, 10))
  }
  expect(check()).toBe(true)
}

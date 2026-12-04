import { afterEach, describe, expect, it } from 'vitest'
import { WebSocketServer } from 'ws'
import type { CloseInfo, ServerMessage } from '@dovetail-ts/protocol'
import { createDovetailServer, listen } from '../../server/src/index.ts'
import { WebSocketTransport } from '../src/index.ts'

const cleanups: (() => Promise<void> | void)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function nodeServer() {
  const listening = await listen(createDovetailServer(), { port: 0 })
  cleanups.push(() => listening.close())
  return `${listening.url.replace('http', 'ws')}/ws`
}

const nextMessage = (transport: WebSocketTransport) =>
  new Promise<ServerMessage>(resolve => {
    const stop = transport.onMessage(message => {
      stop()
      resolve(message)
    })
  })

const nextClose = (transport: WebSocketTransport) =>
  new Promise<CloseInfo>(resolve => transport.onClose(resolve))

describe('WebSocketTransport', () => {
  it('opens, sends and gets messages of the Node server', async () => {
    const transport = new WebSocketTransport({ url: await nodeServer() })
    expect(transport.isOpen).toBe(false)
    await transport.open()
    expect(transport.isOpen).toBe(true)
    const welcome = nextMessage(transport)
    transport.send({ type: 'hello', versions: [1] })
    expect(await welcome).toMatchObject({ type: 'welcome', version: 1 })
    const error = nextMessage(transport)
    transport.sendText('{"type":"join"}')
    expect(await error).toMatchObject({ type: 'error', code: 'invalid-message' })
    const closed = nextClose(transport)
    transport.close(1000, 'bye')
    expect(await closed).toMatchObject({ code: 1000, wasClean: true })
    expect(transport.isOpen).toBe(false)
    expect(() => transport.send({ type: 'ping', id: 'p' })).toThrow(/not open/)
  })

  it('rejects open when the server is not there', async () => {
    const transport = new WebSocketTransport({ url: 'ws://127.0.0.1:9/ws' })
    await expect(transport.open()).rejects.toThrow(/could not open/)
  })

  it('closes with 1007 when the server sends a frame that is not valid', async () => {
    const wss = new WebSocketServer({ port: 0 })
    cleanups.push(() => new Promise(done => wss.close(() => done())))
    wss.on('connection', ws => ws.send('{"type":"welcome"}'))
    await new Promise(resolve => wss.once('listening', resolve))
    const port = (wss.address() as { port: number }).port
    const transport = new WebSocketTransport({ url: `ws://127.0.0.1:${port}` })
    const closed = nextClose(transport)
    await transport.open()
    expect(await closed).toMatchObject({ code: 1007 })
  })

  it('reports a close by the server', async () => {
    const wss = new WebSocketServer({ port: 0 })
    cleanups.push(() => new Promise(done => wss.close(() => done())))
    wss.on('connection', ws => ws.close(4000, 'go away'))
    await new Promise(resolve => wss.once('listening', resolve))
    const port = (wss.address() as { port: number }).port
    const transport = new WebSocketTransport({ url: `ws://127.0.0.1:${port}` })
    const closed = nextClose(transport)
    await transport.open()
    expect(await closed).toMatchObject({ code: 4000, reason: 'go away' })
  })

  it('closes a socket that is still opening, and rejects the open', async () => {
    const wss = new WebSocketServer({ port: 0 })
    cleanups.push(() => new Promise(done => wss.close(() => done())))
    await new Promise(resolve => wss.once('listening', resolve))
    const port = (wss.address() as { port: number }).port
    const transport = new WebSocketTransport({ url: `ws://127.0.0.1:${port}` })
    const opened = transport.open()
    transport.close()
    await expect(opened).rejects.toThrow(/closed while it opened/)
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(transport.isOpen).toBe(false)
    expect(wss.clients.size).toBe(0)
  })
})

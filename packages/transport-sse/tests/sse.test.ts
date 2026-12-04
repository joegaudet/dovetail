import { afterEach, describe, expect, it } from 'vitest'
import type { CloseInfo, ServerMessage } from '@dovetail-ts/protocol'
import { createDovetailServer, listen } from '../../server/src/index.ts'
import type { DovetailServer } from '../../server/src/index.ts'
import { SseTransport } from '../src/index.ts'

const cleanups: (() => Promise<void> | void)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function nodeServer(server: DovetailServer = createDovetailServer()) {
  const listening = await listen(server, { port: 0 })
  cleanups.push(() => listening.close())
  return `${listening.url}/sse`
}

/** The messages of a transport, in order. */
function inbox(transport: SseTransport) {
  const messages: ServerMessage[] = []
  const waiters: ((m: ServerMessage) => void)[] = []
  transport.onMessage(m => (waiters.length ? waiters.shift()?.(m) : messages.push(m)))
  return () =>
    new Promise<ServerMessage>(resolve =>
      messages.length ? resolve(messages.shift() as ServerMessage) : waiters.push(resolve),
    )
}

const sseResponse = (text: string) =>
  new Response(text, { headers: { 'content-type': 'text/event-stream' } })

describe('SseTransport', () => {
  it('speaks the protocol with the Node server, and keeps the order of the frames', async () => {
    const transport = new SseTransport({ url: await nodeServer() })
    await transport.open()
    expect(transport.isOpen).toBe(true)
    const next = inbox(transport)
    transport.send({ type: 'hello', versions: [1] })
    for (let i = 0; i < 10; i++) transport.send({ type: 'ping', id: `p${i}` })
    expect(await next()).toMatchObject({ type: 'welcome' })
    for (let i = 0; i < 10; i++) expect(await next()).toEqual({ type: 'pong', ref: `p${i}` })
    transport.sendText('nope')
    expect(await next()).toMatchObject({ type: 'error', code: 'invalid-message' })
    transport.close()
    expect(transport.isOpen).toBe(false)
  })

  it('reports the close when the server closes the stream', async () => {
    const server = createDovetailServer()
    const transport = new SseTransport({ url: await nodeServer(server) })
    await transport.open()
    const closed = new Promise<CloseInfo>(resolve => transport.onClose(resolve))
    server.close()
    expect(await closed).toMatchObject({ wasClean: false })
  })

  it('rejects open when the endpoint answers an error', async () => {
    const transport = new SseTransport({
      url: 'http://example.test/sse',
      fetch: async () => new Response('no', { status: 401 }),
    })
    await expect(transport.open()).rejects.toThrow(/401/)
  })

  it('rejects open when the first event is not `open`', async () => {
    const transport = new SseTransport({
      url: 'http://example.test/sse',
      fetch: async () => sseResponse('data: {"type":"pong","ref":"x"}\n\n'),
    })
    await expect(transport.open()).rejects.toThrow(/open event/)
  })

  it('closes with 1007 when the server sends a frame that is not valid', async () => {
    const transport = new SseTransport({
      url: 'http://example.test/sse',
      fetch: async (_url, init) =>
        init?.method === 'POST'
          ? new Response(null, { status: 202 })
          : sseResponse('event: open\ndata: {"connection":"c1"}\n\ndata: {"type":"nope"}\n\n'),
    })
    const closed = new Promise<CloseInfo>(resolve => transport.onClose(resolve))
    await transport.open()
    expect(await closed).toMatchObject({ code: 1007 })
  })

  it('sends the connection id in a header, not in the URL (S14)', async () => {
    const posts: { url: string; headers: Record<string, string> }[] = []
    const transport = new SseTransport({
      url: 'http://example.test/sse',
      headers: { authorization: 'Bearer t1' },
      fetch: async (url, init) => {
        if (init?.method !== 'POST')
          return sseResponse('event: open\ndata: {"connection":"c1"}\n\n')
        posts.push({ url, headers: init.headers as Record<string, string> })
        return new Response(null, { status: 202 })
      },
    })
    await transport.open()
    transport.send({ type: 'ping', id: 'p1' })
    await new Promise(r => setTimeout(r, 0))
    expect(posts).toEqual([
      {
        url: 'http://example.test/sse',
        headers: expect.objectContaining({
          'dovetail-connection': 'c1',
          authorization: 'Bearer t1',
        }),
      },
    ])
  })

  it('closes when a POST fails', async () => {
    let stop = () => {}
    const transport = new SseTransport({
      url: 'http://example.test/sse',
      fetch: async (_url, init) => {
        if (init?.method === 'POST') return new Response(null, { status: 404 })
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode('event: open\ndata: {"connection":"c1"}\n\n'),
            )
            stop = () => controller.close()
          },
        })
        init?.signal?.addEventListener('abort', () => stop())
        return new Response(body, { headers: { 'content-type': 'text/event-stream' } })
      },
    })
    const closed = new Promise<CloseInfo>(resolve => transport.onClose(resolve))
    await transport.open()
    transport.send({ type: 'ping', id: 'p1' })
    expect(await closed).toMatchObject({ code: 1011, wasClean: false })
  })
})

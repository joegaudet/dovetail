import { afterEach, describe, expect, it } from 'vitest'
import { createDovetailServer, listen } from '../src/index.ts'
import type { DovetailServer } from '../src/index.ts'

let running: { close(): Promise<void> } | undefined
afterEach(async () => {
  await running?.close()
  running = undefined
})

async function start(server: DovetailServer = createDovetailServer()) {
  const listening = await listen(server, { port: 0 })
  running = listening
  return listening
}

/** The events of an SSE response. A small reader: the server package has no SSE client. */
async function* parseSse(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder()
  let buffer = ''
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true })
    let end: number
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      const field = (name: string) =>
        block
          .split('\n')
          .filter(line => line.startsWith(`${name}:`))
          .map(line => line.slice(name.length + 1).trimStart())
      if (field('data').length)
        yield { event: field('event')[0] ?? 'message', data: field('data').join('\n') }
    }
  }
}

/** A raw WebSocket client that keeps each frame in a queue. */
async function socket(url: string) {
  const ws = new WebSocket(url)
  const frames: unknown[] = []
  const waiters: ((frame: unknown) => void)[] = []
  ws.addEventListener('message', event => {
    const frame = JSON.parse(String(event.data))
    const waiter = waiters.shift()
    if (waiter) waiter(frame)
    else frames.push(frame)
  })
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve)
    ws.addEventListener('error', reject)
  })
  return {
    ws,
    next: () =>
      new Promise(resolve => (frames.length ? resolve(frames.shift()) : waiters.push(resolve))),
  }
}

describe('the WebSocket endpoint', () => {
  it('speaks the protocol, and answers a frame that is not valid with an error', async () => {
    const { url } = await start()
    const c = await socket(`${url.replace('http', 'ws')}/ws`)
    c.ws.send('{"type":"hello","versions":[1]}')
    expect(await c.next()).toMatchObject({ type: 'welcome', version: 1 })
    c.ws.send('{"type":"join","id":"r1"}')
    expect(await c.next()).toMatchObject({ type: 'error', code: 'invalid-message' })
    c.ws.close()
  })
})

describe('the SSE endpoint', () => {
  it('opens a stream with a connection id, and takes frames by POST', async () => {
    const { url } = await start()
    const abort = new AbortController()
    const response = await fetch(`${url}/sse`, { signal: abort.signal })
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const events = parseSse(response.body as ReadableStream<Uint8Array>)
    const open = (await events.next()).value
    expect(open?.event).toBe('open')
    const id = JSON.parse(open?.data ?? '{}').connection as string
    const post = (body: string) => fetch(`${url}/sse/${id}`, { method: 'POST', body })
    expect((await post('{"type":"hello","versions":[1]}')).status).toBe(202)
    expect(JSON.parse((await events.next()).value?.data ?? '')).toMatchObject({ type: 'welcome' })
    expect((await fetch(`${url}/sse/nope`, { method: 'POST', body: '{}' })).status).toBe(404)
    abort.abort()
  })

  it('refuses a POST that is larger than the message limit', async () => {
    const server = createDovetailServer({ limits: { maxMessageBytes: 64 } })
    const { url } = await start(server)
    const abort = new AbortController()
    const response = await fetch(`${url}/sse`, { signal: abort.signal })
    const events = parseSse(response.body as ReadableStream<Uint8Array>)
    const id = JSON.parse((await events.next()).value?.data ?? '{}').connection as string
    const big = await fetch(`${url}/sse/${id}`, { method: 'POST', body: 'x'.repeat(1000) })
    expect(big.status).toBe(413)
    abort.abort()
  })

  it('closes the session when the client stops the stream', async () => {
    const server = createDovetailServer()
    const { url } = await start(server)
    const abort = new AbortController()
    const response = await fetch(`${url}/sse`, { signal: abort.signal })
    await parseSse(response.body as ReadableStream<Uint8Array>).next()
    expect(server.connections).toBe(1)
    abort.abort()
    await expect.poll(() => server.connections).toBe(0)
  })
})

describe('the notification endpoints', () => {
  const payload = {
    verb: 'commented',
    actor: { type: 'user', id: 'u1' },
    target: { type: 'note', id: '7' },
  }

  it('lists pages of notifications and marks all as read, for the user of the token', async () => {
    const server = createDovetailServer({
      authenticate: token => (token === 'secret-u2' ? { id: 'u2' } : null),
    })
    const { url } = await start(server)
    for (let i = 0; i < 3; i++) await server.notify('u2', { ...payload, id: `n${i}` })
    await server.notify('u3', payload)
    const get = (query: string, token = 'secret-u2') =>
      fetch(`${url}/notifications${query}`, { headers: { authorization: `Bearer ${token}` } })
    const first = await get('?limit=2')
    expect(first.headers.get('content-type')).toContain('application/vnd.api+json')
    const page = await first.json()
    expect(page.data.map((n: { id: string }) => n.id)).toEqual(['n2', 'n1'])
    expect(page.meta).toEqual({ next: 'n1', unread: 3 })
    const second = await (await get(`?limit=2&before=${page.meta.next}`)).json()
    expect(second.data.map((n: { id: string }) => n.id)).toEqual(['n0'])
    const read = await fetch(`${url}/notifications/read-all`, {
      method: 'POST',
      headers: { authorization: 'Bearer secret-u2' },
    })
    expect(await read.json()).toEqual({ meta: { updated: 3 } })
    expect((await (await get('?filter=unread')).json()).data).toEqual([])
  })

  it('answers 401 with no user, and the answer does not show the token', async () => {
    const server = createDovetailServer({ authenticate: () => null })
    const { url } = await start(server)
    const response = await fetch(`${url}/notifications`, {
      headers: { authorization: 'Bearer leaked-token' },
    })
    expect(response.status).toBe(401)
    expect(await response.text()).not.toContain('leaked-token')
  })

  it('answers 400 for a filter that is not known', async () => {
    const server = createDovetailServer({ authenticate: () => ({ id: 'u1' }) })
    const { url } = await start(server)
    const response = await fetch(`${url}/notifications?filter=nope`, {
      headers: { authorization: 'Bearer t1' },
    })
    expect(response.status).toBe(400)
  })
})

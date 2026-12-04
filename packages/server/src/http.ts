// The HTTP side of the server, on Hono: the WebSocket endpoint, the SSE endpoint and the
// notification endpoints (ADR 0012). `listen` serves them on Node with `ws`.
import { serve, upgradeWebSocket } from '@hono/node-server'
import { Hono } from 'hono'
import type { Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { streamSSE } from 'hono/streaming'
import { WebSocketServer } from 'ws'
import type { DovetailServer, User } from './server'
import { TextSocket } from './socket'

const JSON_API = { 'content-type': 'application/vnd.api+json' }

/** The parts of a `ws` socket (the `raw` of the Hono context on Node) that the routes use. */
interface NodeSocket {
  bufferedAmount: number
  ping(): void
  terminate(): void
  on(event: 'pong', listener: () => void): unknown
}

const isNodeSocket = (raw: unknown): raw is NodeSocket =>
  typeof raw === 'object' && raw !== null && 'ping' in raw && 'terminate' in raw

/** An interval that does not keep the process alive. */
function every(ms: number, run: () => void): ReturnType<typeof setInterval> {
  const timer = setInterval(run, ms)
  timer.unref?.()
  return timer
}
const FILTERS = ['unread', 'all', 'archived'] as const
/** A comment line keeps an idle SSE stream open through proxies. */
const HEARTBEAT_MS = 15_000

/**
 * The routes of a Dovetail server, to mount in a Hono app:
 *
 * - `GET /ws`: the WebSocket endpoint. It needs the `ws` server of `listen` (or of your own
 *   `serve` call with `websocket`).
 * - `GET /sse` and `POST /sse`: the SSE endpoint. Each POST names its stream in the
 *   `Dovetail-Connection` header, and has the `Authorization` header of the stream.
 * - `GET /notifications` and `POST /notifications/read-all`: the notifications of the user of
 *   the `Authorization: Bearer <token>` header.
 */
export function dovetailRoutes<U extends User>(server: DovetailServer<U>): Hono {
  const app = new Hono()
  /** The open SSE streams: the socket and the `Authorization` header of each one. */
  const streams = new Map<string, { socket: TextSocket; auth: string }>()

  app.get(
    '/ws',
    upgradeWebSocket(() => {
      let socket: TextSocket | undefined
      let pinger: ReturnType<typeof setInterval> | undefined
      return {
        onOpen(_event, ws) {
          const raw = isNodeSocket(ws.raw) ? ws.raw : undefined
          socket = new TextSocket(
            {
              send: text => ws.send(text),
              close: (code, reason) => ws.close(code, reason),
              buffered: () => raw?.bufferedAmount ?? 0,
            },
            server.limits,
          )
          if (raw) {
            // A socket that does not answer a ping in one interval is dead: end it.
            let alive = true
            raw.on('pong', () => (alive = true))
            pinger = every(server.limits.pingMs, () => {
              if (!alive) return raw.terminate()
              alive = false
              raw.ping()
            })
          }
          server.accept(socket)
        },
        onMessage(event, ws) {
          // The ws server of the host can have no maxPayload, so check the size here too.
          const data = typeof event.data === 'string' ? event.data : ''
          if (data.length > server.limits.maxMessageBytes) return ws.close(1009, 'too large')
          // A binary frame is not JSON text, so it gets an `invalid-message` error.
          socket?.receive(data)
        },
        onClose(event) {
          clearInterval(pinger)
          socket?.closed({ code: event.code, reason: event.reason, wasClean: event.wasClean })
        },
      }
    }),
  )

  app.get('/sse', c => {
    if (server.connections >= server.limits.maxConnections) {
      return c.json({ errors: [{ status: '503', title: 'Too many connections' }] }, 503, JSON_API)
    }
    return streamSSE(c, async stream => {
      const id = crypto.randomUUID()
      let end = () => {}
      const ended = new Promise<void>(resolve => (end = resolve))
      // The bytes that the client did not read yet: a write resolves when the stream takes it.
      let buffered = 0
      const socket = new TextSocket(
        {
          send: text => {
            buffered += text.length
            void stream.writeSSE({ data: text }).then(() => (buffered -= text.length))
          },
          close: () => end(),
          buffered: () => buffered,
        },
        server.limits,
      )
      stream.onAbort(() => end())
      await stream.writeSSE({ event: 'open', data: JSON.stringify({ connection: id }) })
      streams.set(id, { socket, auth: c.req.header('authorization') ?? '' })
      server.accept(socket)
      const heartbeat = every(HEARTBEAT_MS, () => void stream.write(': ping\n\n'))
      await ended
      clearInterval(heartbeat)
      streams.delete(id)
      socket.closed({ code: 1001, reason: 'the stream closed', wasClean: false })
    })
  })

  // The connection id is a secret, so it goes in a header: a URL goes to the access logs.
  app.post('/sse', bodyLimit({ maxSize: server.limits.maxMessageBytes }), async c => {
    const stream = streams.get(c.req.header('dovetail-connection') ?? '')
    if (!stream) return c.json({ errors: [{ status: '404', title: 'Not found' }] }, 404)
    if ((c.req.header('authorization') ?? '') !== stream.auth)
      return c.json({ errors: [{ status: '403', title: 'Forbidden' }] }, 403)
    stream.socket.receive(await c.req.text())
    return c.body(null, 202)
  })

  const user = async (c: Context) => {
    const header = c.req.header('authorization') ?? ''
    const token = header.startsWith('Bearer ') ? header.slice(7) : undefined
    return server.authenticate(token)
  }
  const unauthorized = (c: Context) =>
    c.json({ errors: [{ status: '401', title: 'Unauthorized' }] }, 401, JSON_API)

  app.get('/notifications', async c => {
    const who = await user(c)
    if (!who) return unauthorized(c)
    const filter = c.req.query('filter') ?? 'all'
    if (!(FILTERS as readonly string[]).includes(filter)) {
      return c.json({ errors: [{ status: '400', title: 'Unknown filter' }] }, 400, JSON_API)
    }
    const limit = Number(c.req.query('limit') ?? 20)
    const page = await server.notifications.list(who.id, {
      filter: filter as (typeof FILTERS)[number],
      before: c.req.query('before'),
      limit: Number.isFinite(limit) ? limit : 20,
    })
    const unread = await server.notifications.unreadCount(who.id)
    return c.json({ data: page.data, meta: { next: page.next, unread } }, 200, JSON_API)
  })

  app.post('/notifications/read-all', async c => {
    const who = await user(c)
    if (!who) return unauthorized(c)
    return c.json({ meta: { updated: await server.markAllRead(who.id) } }, 200, JSON_API)
  })

  return app
}

export interface ListenOptions {
  /** Default 3000. Give 0 for a free port. */
  port?: number
  hostname?: string
  /** The path of the routes. Default `/`. */
  path?: string
}

export interface Listening {
  port: number
  /** The base URL of the routes, as `http://localhost:3000/dovetail`. */
  url: string
  /** Closes each connection and stops the server. */
  close(): Promise<void>
}

/** Serves the routes of `server` on Node. */
export function listen<U extends User>(
  server: DovetailServer<U>,
  options: ListenOptions = {},
): Promise<Listening> {
  const path = options.path ?? '/'
  const app = new Hono().route(path, dovetailRoutes(server))
  const wss = new WebSocketServer({ noServer: true, maxPayload: server.limits.maxMessageBytes })
  return new Promise(resolve => {
    const http = serve(
      {
        fetch: app.fetch,
        port: options.port ?? 3000,
        hostname: options.hostname,
        websocket: { server: wss },
      },
      info => {
        const base = `http://${options.hostname ?? 'localhost'}:${info.port}`
        resolve({
          port: info.port,
          url: path === '/' ? base : `${base}${path}`,
          close: () =>
            new Promise(done => {
              server.close()
              wss.close()
              http.close(() => done())
              // An SSE stream stays open, so close each connection now.
              if ('closeAllConnections' in http) http.closeAllConnections()
            }),
        })
      },
    )
  })
}

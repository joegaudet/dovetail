import { afterEach, describe, expect, it } from 'vitest'
import { SpanKind, SpanStatusCode, context, trace } from '@opentelemetry/api'
import type { ClientTransport, ServerMessage } from '@dovetail-ts/protocol'
import { installOtel, uninstallOtel } from '../../core/tests/otel.ts'
import { FakeHub } from '../../test-support/src/index.ts'
import { TRACER_NAME, createDovetailServer } from '../src/index.ts'
import type { DovetailServer, DovetailServerOptions } from '../src/index.ts'

const TRACE_ID = '0af7651916cd43dd8448eb211c80319c'
const PARENT_ID = 'b7ad6b7169203331'
const TRACEPARENT = `00-${TRACE_ID}-${PARENT_ID}-01`

const note = {
  op: 'upsert' as const,
  document: { data: { type: 'note', id: 'secret-id', attributes: { title: 'Secret' } } },
}

let server: DovetailServer | undefined
afterEach(() => {
  server?.close()
  uninstallOtel()
})

/** A client that joined `room`, with its messages in a queue. */
async function joined(hub: FakeHub, room: string) {
  const transport: ClientTransport = hub.connect()
  const inbox: ServerMessage[] = []
  const waiters: ((m: ServerMessage) => void)[] = []
  transport.onMessage(m => {
    const waiter = waiters.shift()
    if (waiter) waiter(m)
    else inbox.push(m)
  })
  const next = () =>
    new Promise<ServerMessage>((resolve, reject) => {
      const m = inbox.shift()
      if (m) return resolve(m)
      waiters.push(resolve)
      setTimeout(() => reject(new Error('no message')), 500)
    })
  await transport.open()
  transport.send({ type: 'hello', versions: [1], token: 'u1', traceparent: TRACEPARENT })
  await next()
  transport.send({ type: 'join', id: 'j', room, traceparent: TRACEPARENT })
  await next()
  return { send: transport.send.bind(transport), next }
}

async function setup(options: DovetailServerOptions = {}, room = 'note:1') {
  const hub = new FakeHub()
  const s = (server = createDovetailServer({
    authenticate: token => ({ id: token ?? 'anonymous' }),
    onWarning: () => {},
    ...options,
  }))
  hub.onConnection(peer => s.accept(peer))
  return { a: await joined(hub, room), b: await joined(hub, room) }
}

describe('the trace context of the server (ADR 0029)', () => {
  it('has the name of the package as the name of its tracer', () => {
    expect(TRACER_NAME).toBe('@dovetail-ts/server')
  })

  it('makes the handling of a write a child of the context of the write', async () => {
    const recorder = installOtel()
    const { a } = await setup()
    a.send({ type: 'write', id: 'w1', room: 'note:1', op: note, traceparent: TRACEPARENT })
    expect(await a.next()).toMatchObject({ type: 'ack', ref: 'w1' })
    expect(recorder.spans).toHaveLength(1)
    expect(recorder.span('process dovetail.write')).toMatchObject({
      tracer: TRACER_NAME,
      kind: SpanKind.CONSUMER,
      traceId: TRACE_ID,
      parentSpanId: PARENT_ID,
      ended: true,
      status: { code: SpanStatusCode.UNSET },
      attributes: {
        'messaging.system': 'dovetail',
        'messaging.operation.type': 'process',
        'messaging.operation.name': 'write',
        'messaging.message.id': 'w1',
        'dovetail.op': 'upsert',
        'dovetail.write.outcome': 'ack',
      },
    })
  })

  it('calls handleWrite in the span, so a span of the host is a child of it', async () => {
    const recorder = installOtel()
    const { a } = await setup({
      handleWrite: async () => {
        await Promise.resolve()
        trace.getTracer('host').startSpan('host').end()
        return { ok: true }
      },
    })
    a.send({ type: 'write', id: 'w1', room: 'note:1', op: note, traceparent: TRACEPARENT })
    await a.next()
    const span = recorder.span('process dovetail.write')
    expect(recorder.span('host')).toMatchObject({ traceId: TRACE_ID, parentSpanId: span.spanId })
    expect(trace.getSpan(context.active())).toBeUndefined()
  })

  it('puts no trace context on the feed of a write', async () => {
    installOtel()
    const { a, b } = await setup()
    a.send({
      type: 'write',
      id: 'w1',
      room: 'note:1',
      op: note,
      traceparent: TRACEPARENT,
      tracestate: 'vendor=opaque',
    })
    expect(await a.next()).toEqual({ type: 'ack', ref: 'w1', cursor: expect.any(String) })
    expect(await b.next()).toEqual({
      type: 'feed',
      room: 'note:1',
      cursor: expect.any(String),
      ops: [note],
    })
  })

  it('starts a new trace for a write with no context', async () => {
    const recorder = installOtel()
    const { a, b } = await setup()
    a.send({ type: 'write', id: 'w1', room: 'note:1', op: note })
    await a.next()
    expect(recorder.span('process dovetail.write').parentSpanId).toBeUndefined()
    expect(await b.next()).not.toHaveProperty('traceparent')
  })

  it('records a reject as the outcome, and sends no feed', async () => {
    const recorder = installOtel()
    const { a } = await setup({ handleWrite: () => ({ ok: false, status: 422, errors: [] }) })
    a.send({ type: 'write', id: 'w1', room: 'note:1', op: note, traceparent: TRACEPARENT })
    expect(await a.next()).toMatchObject({ type: 'reject', ref: 'w1' })
    expect(recorder.span('process dovetail.write')).toMatchObject({
      ended: true,
      attributes: { 'dovetail.write.outcome': 'reject', 'dovetail.write.status': 422 },
    })
  })

  it('ends the span with the error code when the server refuses the write', async () => {
    const recorder = installOtel()
    const { a } = await setup({ authorize: (_user, _room, action) => action === 'join' })
    a.send({ type: 'write', id: 'w1', room: 'note:1', op: note, traceparent: TRACEPARENT })
    expect(await a.next()).toMatchObject({ type: 'error', ref: 'w1', code: 'forbidden' })
    expect(recorder.span('process dovetail.write')).toMatchObject({
      ended: true,
      status: { code: SpanStatusCode.ERROR },
      attributes: { 'dovetail.write.outcome': 'error', 'error.type': 'forbidden' },
    })
  })

  it('ends the span with `internal` when a hook throws, and does not record the exception', async () => {
    const recorder = installOtel()
    const { a } = await setup({
      handleWrite: () => {
        throw new Error('db password hunter2')
      },
      onError: () => {},
    })
    a.send({ type: 'write', id: 'w1', room: 'note:1', op: note, traceparent: TRACEPARENT })
    expect(await a.next()).toMatchObject({ type: 'error', code: 'internal' })
    const span = recorder.span('process dovetail.write')
    expect(span).toMatchObject({ ended: true, attributes: { 'error.type': 'internal' } })
    expect(JSON.stringify(span)).not.toContain('hunter2')
  })

  it('puts no room, no record and no user in the span', async () => {
    const recorder = installOtel()
    const { a } = await setup()
    a.send({ type: 'write', id: 'w1', room: 'note:1', op: note, traceparent: TRACEPARENT })
    await a.next()
    const text = JSON.stringify(recorder.span('process dovetail.write'))
    for (const word of ['note:1', 'secret-id', 'Secret', 'u1']) expect(text).not.toContain(word)
  })

  it('makes no span for hello, join, leave and ping', async () => {
    const recorder = installOtel()
    const { a } = await setup()
    a.send({ type: 'ping', id: 'p1' })
    await a.next()
    a.send({ type: 'leave', id: 'l1', room: 'note:1', traceparent: TRACEPARENT })
    expect(await a.next()).toEqual({ type: 'ack', ref: 'l1' })
    expect(recorder.spans).toEqual([])
  })

  describe('with no OpenTelemetry SDK', () => {
    it('handles the write as before, and puts no trace context on the ack and the feed', async () => {
      const { a, b } = await setup()
      a.send({
        type: 'write',
        id: 'w1',
        room: 'note:1',
        op: note,
        traceparent: TRACEPARENT,
        tracestate: 'vendor=opaque',
      })
      expect(await a.next()).toEqual({ type: 'ack', ref: 'w1', cursor: expect.any(String) })
      expect(await b.next()).toEqual({
        type: 'feed',
        room: 'note:1',
        cursor: expect.any(String),
        ops: [note],
      })
    })
  })

  it('puts no trace context on the feed of a notification write', async () => {
    const { a, b } = await setup({}, 'user:u1')
    const s = server as DovetailServer
    const created = await s.notify('u1', {
      verb: 'commented',
      actor: { type: 'user', id: 'u2' },
      target: { type: 'note', id: '1' },
    })
    await a.next()
    await b.next()
    a.send({
      type: 'write',
      id: 'w1',
      room: 'user:u1',
      op: {
        op: 'upsert',
        document: {
          data: {
            type: 'notification',
            id: created.id,
            attributes: { readAt: '2026-12-03T12:00:00.000Z' },
          },
        },
      },
      traceparent: TRACEPARENT,
    })
    expect(await a.next()).toMatchObject({ type: 'ack', ref: 'w1' })
    const feed = await b.next()
    expect(feed).toMatchObject({ type: 'feed', room: 'user:u1' })
    expect(feed).not.toHaveProperty('traceparent')
  })
})

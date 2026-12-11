import { afterEach, describe, expect, it } from 'vitest'
import { SpanKind, SpanStatusCode, context, trace } from '@opentelemetry/api'
import { parseMessage } from '@dovetail-ts/protocol'
import type { StoreOp } from '@dovetail-ts/protocol'
import { Connection, NetworkError, TRACER_NAME } from '../src/index.ts'
import { FakeServer, settle } from './helpers.ts'
import type { FakeServerOptions } from './helpers.ts'
import { installOtel, traceparentOf, uninstallOtel } from './otel.ts'

const op: StoreOp = { op: 'delete', ref: { type: 'note', id: '1' } }

function setup(serverOptions: FakeServerOptions = {}) {
  const server = new FakeServer(serverOptions)
  const connection = new Connection({
    transport: () => server.hub.connect(),
    clock: server.clock,
    network: server.network,
    random: () => 1,
    backoff: { base: 100, max: 1000 },
  })
  return { server, clock: server.clock, connection }
}

/** Runs `run` in a span of the host, as the code of an app that has a tracer. */
function inHostSpan<T>(run: () => T) {
  const span = trace.getTracer('host').startSpan('host')
  const result = context.with(trace.setSpan(context.active(), span), run)
  span.end()
  return result
}

afterEach(uninstallOtel)

describe('the trace context of the client (ADR 0029)', () => {
  it('has the name of the package as the name of its tracer', () => {
    expect(TRACER_NAME).toBe('@dovetail-ts/core')
  })

  it('puts the active context on hello, join and leave, and makes no span for them', async () => {
    const recorder = installOtel()
    const { server, clock, connection } = setup()
    inHostSpan(() => connection.connect())
    await settle(clock)
    const joining = inHostSpan(() => connection.join('note:1'))
    await settle(clock)
    await joining
    const leaving = inHostSpan(() => connection.leave('note:1'))
    await settle(clock)
    await leaving

    const hosts = recorder.spans.filter(span => span.name === 'host')
    expect(recorder.spans).toHaveLength(3)
    expect(server.sent('hello')[0]?.traceparent).toBe(traceparentOf(hosts[0]!))
    expect(server.sent('join')[0]?.traceparent).toBe(traceparentOf(hosts[1]!))
    expect(server.sent('leave')[0]?.traceparent).toBe(traceparentOf(hosts[2]!))
    for (const message of server.received) expect(parseMessage(message).ok).toBe(true)
  })

  it('makes a producer span for a write, and puts the context of that span on the write', async () => {
    const recorder = installOtel()
    const { server, clock, connection } = setup()
    connection.connect()
    await settle(clock)
    const writing = inHostSpan(() => connection.write('w1', 'note:1', op))
    await settle(clock)
    await expect(writing).resolves.toMatchObject({ status: 'ack' })

    const host = recorder.span('host')
    const span = recorder.span('send dovetail.write')
    expect(span).toMatchObject({
      tracer: TRACER_NAME,
      kind: SpanKind.PRODUCER,
      traceId: host.traceId,
      parentSpanId: host.spanId,
      ended: true,
      status: { code: SpanStatusCode.UNSET },
      attributes: {
        'messaging.system': 'dovetail',
        'messaging.operation.type': 'send',
        'messaging.operation.name': 'write',
        'messaging.message.id': 'w1',
        'dovetail.op': 'delete',
        'dovetail.write.outcome': 'ack',
      },
    })
    expect(server.sent('write')[0]).toEqual({
      type: 'write',
      id: 'w1',
      room: 'note:1',
      op,
      traceparent: traceparentOf(span),
    })
  })

  it('puts no room, no record and no token in the span', async () => {
    const recorder = installOtel()
    const { clock, connection } = setup()
    connection.connect()
    await settle(clock)
    const writing = connection.write('w1', 'user:u1', {
      op: 'upsert',
      document: { data: { type: 'note', id: 'secret-id', attributes: { title: 'Secret' } } },
    })
    await settle(clock)
    await writing
    const text = JSON.stringify(recorder.span('send dovetail.write'))
    for (const word of ['user:u1', 'secret-id', 'Secret']) expect(text).not.toContain(word)
  })

  it('records a reject as the outcome of the span', async () => {
    const recorder = installOtel()
    const { clock, connection } = setup({ onWrite: () => ({ status: 422, errors: [] }) })
    connection.connect()
    await settle(clock)
    const writing = connection.write('w1', 'note:1', op)
    await settle(clock)
    await expect(writing).resolves.toMatchObject({ status: 'reject' })
    expect(recorder.span('send dovetail.write')).toMatchObject({
      ended: true,
      attributes: { 'dovetail.write.outcome': 'reject', 'dovetail.write.status': 422 },
    })
  })

  it('ends the span with an error when the write has no answer', async () => {
    const recorder = installOtel()
    const { clock, connection } = setup()
    await expect(connection.write('w1', 'note:1', op)).rejects.toBeInstanceOf(NetworkError)
    expect(recorder.span('send dovetail.write')).toMatchObject({
      ended: true,
      status: { code: SpanStatusCode.ERROR },
      attributes: { 'dovetail.write.outcome': 'error', 'error.type': 'NetworkError' },
    })
    await settle(clock)
  })

  it('puts no context on a ping', async () => {
    installOtel()
    const { server, clock, connection } = setup()
    connection.connect()
    await settle(clock)
    const pinging = inHostSpan(() => connection.ping())
    await settle(clock)
    await pinging
    expect(server.sent('ping')[0]).toEqual({ type: 'ping', id: expect.any(String) })
  })

  it('sends the same messages as before when the host has no OpenTelemetry SDK', async () => {
    const { server, clock, connection } = setup()
    connection.connect()
    await settle(clock)
    const joining = connection.join('note:1')
    await settle(clock)
    await joining
    const writing = connection.write('w1', 'note:1', op)
    await settle(clock)
    await expect(writing).resolves.toMatchObject({ status: 'ack' })
    expect(server.sent('join')[0]).toEqual({ type: 'join', id: expect.any(String), room: 'note:1' })
    expect(server.sent('write')[0]).toEqual({ type: 'write', id: 'w1', room: 'note:1', op })
    for (const message of server.received) {
      expect(message).not.toHaveProperty('traceparent')
      expect(message).not.toHaveProperty('tracestate')
    }
  })
})

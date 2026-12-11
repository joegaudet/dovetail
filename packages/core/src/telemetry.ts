// OpenTelemetry for the client (ADR 0029). The client reads the active context and makes its
// span with `@opentelemetry/api` only: with no SDK in the page, each call is a no-op and the
// messages have no trace context.
//
// - `hello`, `join` and `leave` carry the context that is active when the client sends them.
// - `send dovetail.write`: one write, from the send to the answer of the server. The write
//   carries the context of this span, so the server continues the trace.
//
// The span has no room, no record and no token: a room name can have the id of a user in it.
import { SpanKind, SpanStatusCode, context, propagation, trace } from '@opentelemetry/api'
import type { Context } from '@opentelemetry/api'
import { traceContextOf } from '@dovetail-ts/protocol'
import type { StoreOp, TraceContext } from '@dovetail-ts/protocol'

/** The name of the tracer of the client. */
export const TRACER_NAME = '@dovetail-ts/core'

/** The outcome of a write, as the span needs it. */
export type WriteOutcome = { status: 'ack' } | { status: 'reject'; reject: { status: number } }

/**
 * The trace context of `active` as the fields of a message, from the global propagator. It is
 * empty when the host has no propagator, or when the propagator gives no W3C `traceparent`.
 */
export function traceFields(active: Context = context.active()): TraceContext {
  const carrier: Record<string, string> = {}
  propagation.inject(active, carrier)
  return traceContextOf(carrier)
}

/**
 * Sends one write in a `send dovetail.write` span. `send` gets the trace context for the
 * message. The span ends at the answer, or at the error.
 */
export async function tracedWrite<T extends WriteOutcome>(
  id: string,
  op: StoreOp,
  send: (fields: TraceContext) => Promise<T>,
): Promise<T> {
  const span = trace.getTracer(TRACER_NAME).startSpan('send dovetail.write', {
    kind: SpanKind.PRODUCER,
    attributes: {
      'messaging.system': 'dovetail',
      'messaging.operation.type': 'send',
      'messaging.operation.name': 'write',
      'messaging.message.id': id,
      'dovetail.op': op.op,
    },
  })
  try {
    const result = await send(traceFields(trace.setSpan(context.active(), span)))
    span.setAttribute('dovetail.write.outcome', result.status)
    if (result.status === 'reject') span.setAttribute('dovetail.write.status', result.reject.status)
    return result
  } catch (error) {
    span.setAttribute('dovetail.write.outcome', 'error')
    span.setAttribute('error.type', error instanceof Error ? error.name : 'unknown')
    span.setStatus({ code: SpanStatusCode.ERROR })
    throw error
  } finally {
    span.end()
  }
}

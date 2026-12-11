// OpenTelemetry for the server (ADR 0029). The server reads the trace context of a write and
// makes its span with `@opentelemetry/api` only: with no SDK in the process, each call is a
// no-op, and the server copies the trace context of the write to the feed as it is.
//
// - `process dovetail.write`: the handling of one write, from the check of the room to the
//   answer. It is a child of the context of the write. The `authorize` and `handleWrite` hooks
//   run in it, and the feed of the write carries its context.
//
// The span has no room, no record and no user: a room name can have the id of a user in it.
import { SpanKind, SpanStatusCode, context, propagation, trace } from '@opentelemetry/api'
import type { Span } from '@opentelemetry/api'
import { traceContextOf } from '@dovetail-ts/protocol'
import type { TraceContext, WriteMessage } from '@dovetail-ts/protocol'

/** The name of the tracer of the server. */
export const TRACER_NAME = '@dovetail-ts/server'

/** What the server did with a write. */
export type WriteOutcome = { outcome: 'ack' } | { outcome: 'reject'; status: number }

/**
 * Handles one write in a `process dovetail.write` span. `handle` runs in the context of the
 * span, and gets the trace context for the feed of the write. `errorType` gives the
 * `error.type` of an exception: the span does not record the exception itself.
 */
export async function tracedWrite(
  message: WriteMessage,
  handle: (feedTrace: TraceContext) => Promise<WriteOutcome>,
  errorType: (error: unknown) => string,
): Promise<void> {
  const incoming = traceContextOf(message)
  const parent = propagation.extract(context.active(), incoming)
  const span: Span = trace.getTracer(TRACER_NAME).startSpan(
    'process dovetail.write',
    {
      kind: SpanKind.CONSUMER,
      attributes: {
        'messaging.system': 'dovetail',
        'messaging.operation.type': 'process',
        'messaging.operation.name': 'write',
        'messaging.message.id': message.id,
        'dovetail.op': message.op.op,
      },
    },
    parent,
  )
  const active = trace.setSpan(parent, span)
  const carrier: Record<string, string> = {}
  propagation.inject(active, carrier)
  const outgoing = traceContextOf(carrier)
  // With no propagator, the server is only a relay of the context of the write.
  const feedTrace = outgoing.traceparent === undefined ? incoming : outgoing
  try {
    const result = await context.with(active, () => handle(feedTrace))
    span.setAttribute('dovetail.write.outcome', result.outcome)
    if (result.outcome === 'reject') span.setAttribute('dovetail.write.status', result.status)
  } catch (error) {
    span.setAttribute('dovetail.write.outcome', 'error')
    span.setAttribute('error.type', errorType(error))
    span.setStatus({ code: SpanStatusCode.ERROR })
    throw error
  } finally {
    span.end()
  }
}

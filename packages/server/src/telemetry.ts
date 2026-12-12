// OpenTelemetry for the server (ADR 0029). The server reads the trace context of a write and
// makes its span with `@opentelemetry/api` only: with no SDK in the process, each call is a
// no-op.
//
// - `process dovetail.write`: the handling of one write, from the check of the room to the
//   answer. It is a child of the context of the write. The `authorize` and `handleWrite` hooks
//   run in it.
//
// The trace context stops at the server. No message of the server carries it: the `feed` of a
// write goes to the other members of the room, and the trace id of a user must not go to them.
// The span has no room, no record and no user: a room name can have the id of a user in it.
import { SpanKind, SpanStatusCode, context, propagation, trace } from '@opentelemetry/api'
import type { Span } from '@opentelemetry/api'
import { traceContextOf } from '@dovetail-ts/protocol'
import type { WriteMessage } from '@dovetail-ts/protocol'

/** The name of the tracer of the server. */
export const TRACER_NAME = '@dovetail-ts/server'

/** What the server did with a write. */
export type WriteOutcome = { outcome: 'ack' } | { outcome: 'reject'; status: number }

/**
 * Handles one write in a `process dovetail.write` span. `handle` runs in the context of the
 * span. `errorType` gives the `error.type` of an exception: the span does not record the
 * exception itself.
 */
export async function tracedWrite(
  message: WriteMessage,
  handle: () => Promise<WriteOutcome>,
  errorType: (error: unknown) => string,
): Promise<void> {
  const parent = propagation.extract(context.active(), traceContextOf(message))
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
  try {
    const result = await context.with(active, handle)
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

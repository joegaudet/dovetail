// The trace context of a message (ADR 0029): the two headers of W3C Trace Context, as fields.
// The protocol only carries and checks the two strings. It does not read them, and it has no
// OpenTelemetry dependency: `@dovetail-ts/core` and `@dovetail-ts/server` write and read them.

/**
 * `hello`, `join`, `leave` and `write` can carry it. An old receiver ignores it. No server
 * message carries it: the trace id of a user must not go to the other members of a room.
 */
export interface TraceContext {
  /** The `traceparent` header: visible ASCII, at most `MAX_TRACEPARENT_LENGTH` characters. */
  traceparent?: string
  /** The `tracestate` header: visible ASCII, at most `MAX_TRACESTATE_LENGTH` characters. */
  tracestate?: string
}

/** The maximum length of `traceparent`. Version 00 of the header has 55 characters. */
export const MAX_TRACEPARENT_LENGTH = 256

/** The maximum length of `tracestate`: the length that W3C Trace Context tells a receiver to keep. */
export const MAX_TRACESTATE_LENGTH = 512

/** Visible ASCII: the characters of an HTTP header value, with no control character. */
const VISIBLE_ASCII = /^[\x20-\x7e]+$/

/** Why `value` is not a header of at most `max` characters, or undefined when it is one. */
export function headerProblem(
  value: unknown,
  max: number,
): { code: 'invalid-message' | 'too-large'; message: string } | undefined {
  if (typeof value !== 'string') return { code: 'invalid-message', message: 'must be a string' }
  if (value.length > max) return { code: 'too-large', message: `is longer than ${max}` }
  if (!VISIBLE_ASCII.test(value))
    return { code: 'invalid-message', message: 'must be visible ASCII and not empty' }
  return undefined
}

/**
 * The trace context that `carrier` has, as the fields of a message. It gives only fields that
 * `parseMessage` accepts: a sender uses it on the output of a propagator, so a context that is
 * not valid never stops a message. A `tracestate` goes only with a `traceparent`.
 */
export function traceContextOf(carrier: {
  traceparent?: unknown
  tracestate?: unknown
}): TraceContext {
  const { traceparent, tracestate } = carrier
  if (typeof traceparent !== 'string' || headerProblem(traceparent, MAX_TRACEPARENT_LENGTH))
    return {}
  if (typeof tracestate !== 'string' || headerProblem(tracestate, MAX_TRACESTATE_LENGTH))
    return { traceparent }
  return { traceparent, tracestate }
}

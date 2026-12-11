// A small OpenTelemetry setup for tests, made only with `@opentelemetry/api`: a tracer provider
// that records each span, the W3C Trace Context propagator, and a context manager on
// `AsyncLocalStorage`. The core tests and the server tests use it (ADR 0029).
import { AsyncLocalStorage } from 'node:async_hooks'
import {
  ROOT_CONTEXT,
  SpanStatusCode,
  TraceFlags,
  context,
  createTraceState,
  propagation,
  trace,
} from '@opentelemetry/api'
import type {
  Attributes,
  Context,
  ContextManager,
  Span,
  SpanContext,
  SpanKind,
  SpanOptions,
  SpanStatus,
  TextMapGetter,
  TextMapPropagator,
  TextMapSetter,
  Tracer,
  TracerProvider,
} from '@opentelemetry/api'

/** One span that the recorder got. */
export interface RecordedSpan {
  tracer: string
  name: string
  kind: SpanKind | undefined
  traceId: string
  spanId: string
  parentSpanId: string | undefined
  attributes: Attributes
  status: SpanStatus
  ended: boolean
}

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/

let nextId = 1
const hex = (length: number) => (nextId++).toString(16).padStart(length, '0')

/** The `traceparent` of a span of the recorder. */
export const traceparentOf = (span: Pick<RecordedSpan, 'traceId' | 'spanId'>) =>
  `00-${span.traceId}-${span.spanId}-01`

function recordingSpan(record: RecordedSpan, spanContext: SpanContext): Span {
  const span: Span = {
    spanContext: () => spanContext,
    setAttribute(key, value) {
      record.attributes[key] = value
      return span
    },
    setAttributes(attributes) {
      Object.assign(record.attributes, attributes)
      return span
    },
    addEvent: () => span,
    addLink: () => span,
    addLinks: () => span,
    setStatus(status) {
      record.status = status
      return span
    },
    updateName(name) {
      record.name = name
      return span
    },
    end() {
      record.ended = true
    },
    isRecording: () => !record.ended,
    recordException() {},
  }
  return span
}

/** A tracer provider that keeps each span in `spans`, in the order of their start. */
export class SpanRecorder implements TracerProvider {
  readonly spans: RecordedSpan[] = []

  getTracer(tracer: string): Tracer {
    const startSpan = (name: string, options: SpanOptions = {}, parent = context.active()) => {
      const from = options.root ? undefined : trace.getSpanContext(parent)
      const spanContext: SpanContext = {
        traceId: from?.traceId ?? hex(32),
        spanId: hex(16),
        traceFlags: TraceFlags.SAMPLED,
        ...(from?.traceState ? { traceState: from.traceState } : {}),
      }
      const record: RecordedSpan = {
        tracer,
        name,
        kind: options.kind,
        traceId: spanContext.traceId,
        spanId: spanContext.spanId,
        parentSpanId: from?.spanId,
        attributes: { ...options.attributes },
        status: { code: SpanStatusCode.UNSET },
        ended: false,
      }
      this.spans.push(record)
      return recordingSpan(record, spanContext)
    }
    return {
      startSpan,
      startActiveSpan() {
        throw new Error('SpanRecorder: startActiveSpan is not in use')
      },
    }
  }

  /** The only span with this name. */
  span(name: string): RecordedSpan {
    const found = this.spans.filter(span => span.name === name)
    if (found.length !== 1) throw new Error(`SpanRecorder: ${found.length} spans named ${name}`)
    return found[0] as RecordedSpan
  }
}

/** W3C Trace Context, as the propagator of an SDK reads and writes it. */
const w3c: TextMapPropagator = {
  inject(active: Context, carrier: unknown, setter: TextMapSetter) {
    const spanContext = trace.getSpanContext(active)
    if (!spanContext || !trace.isSpanContextValid(spanContext)) return
    const flags = spanContext.traceFlags.toString(16).padStart(2, '0')
    setter.set(carrier, 'traceparent', `00-${spanContext.traceId}-${spanContext.spanId}-${flags}`)
    const state = spanContext.traceState?.serialize()
    if (state) setter.set(carrier, 'tracestate', state)
  },
  extract(active: Context, carrier: unknown, getter: TextMapGetter) {
    const header = getter.get(carrier, 'traceparent')
    const match = typeof header === 'string' ? TRACEPARENT.exec(header) : null
    if (!match) return active
    const state = getter.get(carrier, 'tracestate')
    return trace.setSpanContext(active, {
      traceId: match[1] as string,
      spanId: match[2] as string,
      traceFlags: Number.parseInt(match[3] as string, 16),
      isRemote: true,
      ...(typeof state === 'string' ? { traceState: createTraceState(state) } : {}),
    })
  },
  fields: () => ['traceparent', 'tracestate'],
}

/** The active context of each async call chain. */
class AsyncContextManager implements ContextManager {
  readonly #storage = new AsyncLocalStorage<Context>()

  active(): Context {
    return this.#storage.getStore() ?? ROOT_CONTEXT
  }

  with<A extends unknown[], F extends (...args: A) => ReturnType<F>>(
    active: Context,
    fn: F,
    thisArg?: ThisParameterType<F>,
    ...args: A
  ): ReturnType<F> {
    return this.#storage.run(active, () => fn.call(thisArg, ...args))
  }

  bind<T>(_active: Context, target: T): T {
    return target
  }

  enable(): this {
    return this
  }

  disable(): this {
    this.#storage.disable()
    return this
  }
}

/** Installs the recorder, the propagator and the context manager as the global ones. */
export function installOtel(): SpanRecorder {
  const recorder = new SpanRecorder()
  trace.setGlobalTracerProvider(recorder)
  propagation.setGlobalPropagator(w3c)
  context.setGlobalContextManager(new AsyncContextManager())
  return recorder
}

/** Removes each global of `installOtel`, so the API is a no-op again. */
export function uninstallOtel(): void {
  trace.disable()
  propagation.disable()
  context.disable()
}

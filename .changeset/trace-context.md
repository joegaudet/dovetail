---
'@dovetail-ts/protocol': minor
'@dovetail-ts/core': minor
'@dovetail-ts/server': minor
'@dovetail-ts/conformance': minor
---

A W3C trace context on the wire (ADR 0029). `hello`, `join`, `leave`, `write` and `feed` can
carry the optional fields `traceparent` and `tracestate`. `parseMessage` checks them, and the
protocol version stays 1. The client puts the active OpenTelemetry context on its messages and
makes a `send dovetail.write` span. The Node server makes a `process dovetail.write` span as a
child of the context of the write, and puts the context on the feed of the write.
`@opentelemetry/api` is a new peer dependency of `@dovetail-ts/core` and `@dovetail-ts/server`.
With no OpenTelemetry SDK, nothing changes. Two new conformance cases: `trace-context` and
`parse-trace-context`.

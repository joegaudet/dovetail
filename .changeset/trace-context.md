---
'@dovetail-ts/protocol': minor
'@dovetail-ts/core': minor
'@dovetail-ts/server': minor
'@dovetail-ts/conformance': minor
---

A W3C trace context on the wire (ADR 0029). `hello`, `join`, `leave` and `write` can carry the
optional fields `traceparent` and `tracestate`. `parseMessage` checks them, and the protocol
version stays 1. The client puts the active OpenTelemetry context on its messages and makes a
`send dovetail.write` span. The Node server makes a `process dovetail.write` span as a child of
the context of the write. No server puts the trace context on a `feed`, so the trace id of a user
does not go to the other members of a room. `@opentelemetry/api` is a new peer dependency of
`@dovetail-ts/core` and `@dovetail-ts/server`. With no OpenTelemetry SDK, nothing changes. Two new
conformance cases: `trace-context` and `parse-trace-context`. An `expect` step of a conformance
case can name the fields that the message must not have (`absent`).

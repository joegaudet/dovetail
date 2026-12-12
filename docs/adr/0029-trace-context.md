# 0029: A W3C trace context on the wire

Status: accepted (2026-12-12). The maintainer accepted the two fields of the protocol. The
maintainer chose not to send the trace context on the `feed`, because the trace id of a user must
not go to the other members of a room.

## Context

Dovetail moves each write from a browser to a server, and then to the other browsers of the
room. A host that has tracing sees two traces that do not connect: one in the page and one on
the server. No message carries a trace context, and each layer makes its messages from fixed
fields, so a host cannot add one.

The Workbench modules agreed on one contract for telemetry (ADR 0001 of Benchdog). A module makes
spans and reads and writes the trace context only through the OpenTelemetry API of its language.
It has no SDK and no exporter. With no SDK in the process, each call is a no-op. In an npm
package, `@opentelemetry/api` is a peer dependency with a wide range. The maintainer accepted
this contract for Dovetail, and agreed to the new dependency (2026-12-11).

`docs/protocol.md` allows an optional field without a new version, when an old receiver can
ignore it and a conformance case covers it (ADR 0024).

## Decisions

- `hello`, `join`, `leave` and `write` can have two optional top-level fields:
  `traceparent` and `tracestate`. They are the two headers of W3C Trace Context, as strings.
  The protocol version stays 1.
- `@dovetail-ts/protocol` only carries and checks the two strings. It keeps zero runtime
  dependencies. `TraceContext` is the type of the two fields, and `traceContextOf(carrier)`
  gives a sender only the fields that `parseMessage` accepts.
- Both parsers (`parseMessage` and `Dovetail::Protocol.parse`) check the fields on the four
  message types: a string of visible ASCII (U+0020 to U+007E), not empty, with at most 256
  characters for `traceparent` and at most 512 for `tracestate`. A wrong field is
  `invalid-message`, and a long field is `too-large`. The two limits are constants
  (`MAX_TRACEPARENT_LENGTH`, `MAX_TRACESTATE_LENGTH`), not fields of `Limits`.
- The parsers do not check the format of W3C Trace Context. A later version of the header can
  be longer than version 00, and a propagator ignores a header that it cannot read. The limit to
  visible ASCII keeps control characters out, so a host can copy a field to an HTTP header.
- `@dovetail-ts/core` and `@dovetail-ts/server` have `@opentelemetry/api` as a peer dependency
  (`^1.0.0`), and as a dev dependency for their tests. Each one exports the name of its tracer
  as `TRACER_NAME`.
- The client puts the active context on `hello`, `join`, `leave` and `write`, with
  `propagation.inject`. It makes one span, `send dovetail.write` (kind PRODUCER), from the send
  of a write to its answer. The write carries the context of that span.
- The Node server reads the context of a `write` with `propagation.extract`. It makes one span,
  `process dovetail.write` (kind CONSUMER), as a child of that context. The `authorize` and
  `handleWrite` hooks run in the context of the span.
- The trace context stops at the server. A server does not put the trace context of a write on
  the `feed`, on the `ack` or on the `reject`, with or without an SDK. The `feed` goes to the
  other members of the room, and the trace id of a user must not go to them. The maintainer
  decided this (2026-12-12).
- No server message carries a trace context. The two fields are unknown fields on a `feed`: the
  parsers do not check them there, and a receiver ignores them, as on a `ping` or an `ack`.
- The Ruby server checks the two fields, and then does not use them. It has no OpenTelemetry
  dependency, and it makes no span.
- A conformance case (`trace-context`) sends a write with a trace context, and fails when the
  `feed` has one of the two fields. For this, an `expect` step can name the fields that the
  message must not have (`absent`).
- The spans have these attributes: `messaging.system` (`dovetail`), `messaging.operation.type`,
  `messaging.operation.name`, `messaging.message.id` (the write id), `dovetail.op` (`upsert` or
  `delete`), `dovetail.write.outcome` (`ack`, `reject` or `error`), `dovetail.write.status` (the
  status of a reject) and `error.type`. The span names have no id in them.
- The spans have no room name, no user, no token and no record. A room name can have the id of
  a user in it (`user:<id>`). The spans do not record an exception: its message can have host
  data in it.
- `ping`, `doc-update`, `doc-sync` and `awareness` carry no trace context and get no span,
  because they are frequent.

## Alternatives

- **One `trace` object on each message.** The two flat fields have the names of the two headers,
  so a propagator reads and writes a message as a carrier with no code between. `reset` of the
  `ack` is also a flat field.
- **A strict check of the `traceparent` format.** A parser then refuses a write for a header of
  a later version of W3C Trace Context. A bad header must not stop a write.
- **The trace context in `op.document.meta`.** It needs no protocol change, but it goes into the
  store, `handleWrite` can replace the document, and it does not cover `hello`, `join`, `leave`
  and a delete.
- **`@opentelemetry/api` as a dependency of `@dovetail-ts/protocol`.** The protocol package has
  no runtime dependency (ADR 0001). It does not need one to carry two strings.
- **`@opentelemetry/api` as an optional peer dependency.** An ES module cannot import a package
  that is possibly not there without a dynamic import, which makes each send asynchronous. The
  API package is small and has no dependency.
- **An SDK in the tests.** The tests use a small recorder, propagator and context manager made
  with the API only (`packages/core/tests/otel.ts`), so the repo gets one new dependency and not
  three.
- **The trace context on the `feed` of a write.** The other members of the room can then connect
  their work to the trace of the writer. But each member then gets the trace id of another user.
  The maintainer refused this. The first form of this change did it, and no release had it.
- **The whole list of spans now** (connect, join, the queue, the feed). This change is about the
  trace context on the wire. The other spans come in later changes.

## Consequences

- A host with an OpenTelemetry SDK in the page and on the Node server sees one trace from the
  write in the page to the `handleWrite` hook. The trace does not continue in the pages of the
  other members.
- A host with no SDK sees no change: the client sends the same messages as before.
- An old server ignores the two fields. The parity
  cases of the two parsers passed on the parsers before this change for each valid message.
- A new server refuses a message with a trace context that is not valid. The client sends only
  fields that pass the check, so this occurs only for another sender.
- The other members of a room do not get the trace id of the writer.
- The context that the client sends is the context that is active at the send. A browser has no
  async context, so `hello`, and a `join` after a reconnect, usually have no context there.
- These parts do not carry the trace context yet: the offline queue (a write that the queue
  sends later starts a new trace), the messages between tabs and the HTTP headers of the
  SSE route. The Ruby server makes no span.

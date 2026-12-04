# 0001: One wire protocol for all servers

Status: accepted (2026-12-03)

## Context

Dovetail has two servers (Node and Rails) and many transports (WebSocket, SSE, ActionCable).
The clients must work with each server in the same way.

## Decision

`@dovetail-ts/protocol` defines all messages: hello and version, join and leave, store feed
documents, doc updates, awareness, ack, reject and error. Each server must pass
`@dovetail-ts/conformance`. A transport moves protocol messages and does not change them.

## Consequences

A new server or transport is done when the conformance suite passes. A protocol change needs
a new protocol version and a test in the suite.

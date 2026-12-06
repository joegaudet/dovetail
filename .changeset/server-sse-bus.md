---
'@dovetail-ts/server': minor
'@dovetail-ts/skills': patch
---

With a `bus`, each `POST /sse` sends its frame on the bus to the server of its stream (ADR 0028), so an SSE client works behind a load balancer with no sticky sessions, and on a Vercel Function. The frames keep their order. The bus carries the SHA-256 of the `Authorization` header, not the token. A POST gets 202 when the bus has the frame, and 503 when the bus fails. The server of the stream ends the stream when the digest is different. Without a bus, nothing changes. The server has two new members: `bus` and `sendFrame(frame)`. The new `nodeServer(server, { path })` gives the Node HTTP server of the routes, with the WebSocket upgrade, before it listens: a Vercel Function exports it. The `dovetail-server` skill tells how to run on Vercel.

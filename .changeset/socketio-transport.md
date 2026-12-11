---
'@dovetail-ts/server': minor
'@dovetail-ts/transport-socketio': minor
'@dovetail-ts/conformance': minor
---

Socket.IO is a transport (ADR 0029). `@dovetail-ts/transport-socketio` is a new package with
`SocketIoTransport`. `listen` and `nodeServer` of `@dovetail-ts/server` add the Socket.IO endpoint
at `socket.io` under `path`; the `socketIo` option turns it off or gives Socket.IO server
options. `attachSocketIo` adds the endpoint to your own Node HTTP server. The conformance suite
runs each case against the Node server over Socket.IO, on WebSocket and on HTTP long-polling.

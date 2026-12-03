# 0007: Auth through host hooks

Status: accepted (2026-12-03)

## Decision

The client calls a host `getToken()` before it connects and when the token expires. The Node
server and the Rails gem call a host `authorize(user, room, action)` hook for each join and
each write. Dovetail has no auth logic of its own.

# 0005: An offline queue in IndexedDB

Status: accepted (2026-12-03)

## Decision

Pending writes stay in IndexedDB. One leader tab, chosen with Web Locks, drains the queue.
Other tabs get updates over a `BroadcastChannel`. Network errors retry with backoff and
jitter. A 4xx reject goes to a dead-letter list, and the UI can retry or discard each item.
Temporary IDs map to server IDs, and dependent writes wait for the writes that they need.

## Consequences

Writes stay after a reload. The page must be open for the queue to drain. A Service Worker
is not used, because Safari does not support Background Sync.

# The offline queue and tabs

Each write goes in a queue in IndexedDB before it goes to the server. So a write made offline
stays after a reload, and goes to the server when the client is online again.

## The parts

| Part               | Job                                                               |
| ------------------ | ----------------------------------------------------------------- |
| `openDovetailDB()` | Opens the IndexedDB database (`dovetail` by default).             |
| `WriteQueue`       | The queued writes and the dead letters, in that database.         |
| `SyncClient`       | Applies each write in the ledger, queues it, and sends the queue. |

```ts
import { SyncClient, WriteQueue, openDovetailDB } from '@dovetail-ts/core'

const sync = new SyncClient({
  connection,
  sink: storeSink(store),
  queue: new WriteQueue(await openDovetailDB()),
})
await sync.start()
```

The Ember service makes these for you when you give it a `sink`. Its `dbName` option sets the
name of the database. The doc updates of the CRDT documents (`IndexedDBDocStorage`) are in the same
database.

## The sync state

`sync.state` is a `SyncState`. `sync.onChange(listener)` runs after each change.

| Field         | What it is                                                 |
| ------------- | ---------------------------------------------------------- |
| `connection`  | The state of the connection.                               |
| `online`      | True when the device is online.                            |
| `leader`      | True when this tab sends the queue.                        |
| `queued`      | The number of queued writes, of all tabs.                  |
| `deadLetters` | The writes that the server rejected.                       |
| `errors`      | The rejected local changes of this tab, which rolled back. |

## The order of the writes

- The queue sends one write at a time, in order.
- A write depends on each earlier write (or dead letter) that changes a record that it changes or
  points to. A write that waits for a dead letter does not go.
- Each queued write keeps the store state of its records before the write (`base`). After a
  reload the store can be empty, so a rollback uses this state. It does not remove a record that
  is on the server.
- At `start()`, the sync client applies each queued write to the store again.

## Retries and dead letters

- A network error, or no answer in the ack timeout, puts the write back in the queue. The queue
  tries again with a backoff and jitter.
- A 4xx reject puts the write in the dead-letter list, and its change rolls back.
- `sync.retry(id)` applies the change again and sends the write again.
- `sync.discard(id)` removes the dead letter and each write that depends on it, at any depth.
  Their changes roll back. Without this, those writes wait for ever.

`<Dovetail::DeadLetters>` shows each dead letter with a Retry and a Discard button:

```hbs
<Dovetail::DeadLetters />
```

It reads the service. Each value can come from an argument in its place: `@deadLetters`,
`@onRetry` and `@onDiscard`.

## The leader tab

Each tab has a sync client, but only one tab sends the queue:

- The tabs ask for a Web Lock (`dovetail-queue`). The tab that holds it is the leader.
- The leader sends the writes of all tabs. It tells the other tabs about each answer over a
  `BroadcastChannel` named `dovetail`.
- Each tab applies each ack to its own ledger, so each tab shows each write.
- `sync.stop()` waits for the send in flight and for each queue read, then gives the lock to
  another tab. After it, the host can close the database.

The options `locks`, `channel` and `lockName` change these parts. Tests give `LOCAL_LOCKS` and no
channel, so two "tabs" can run in one page.

## The limits

- The page must be open for the queue to go. Dovetail does not use a Service Worker, because
  Safari does not support Background Sync.
- A write that the server does not answer goes back in the queue after the ack timeout (15 s), so
  the queue does not stop.

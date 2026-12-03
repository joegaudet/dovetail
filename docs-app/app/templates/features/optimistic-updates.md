# Optimistic updates and conflicts

A local change shows in the store at once. The server then acks it or rejects it. The optimistic
ledger of `@dovetail-ts/core` keeps the state right in both cases.

## Write a change

```ts
await dovetail.write('note:1', {
  op: 'upsert',
  document: { data: { type: 'note', id: '1', attributes: { title: 'Plan' } } },
})
```

`write(room, op)` applies the op to the store at once, and puts it in the offline queue. The
queue sends it as a `write` message with one op:

```json
{
  "type": "write",
  "id": "w7",
  "room": "note:1",
  "op": {
    "op": "upsert",
    "document": { "data": { "type": "note", "id": "1", "attributes": { "title": "Plan" } } }
  }
}
```

The id of the queued write is also the id of the `write` message. So a server can see a resend
after a lost ack.

## Ack: rebase on the server state

The server answers `ack`. When the server changed the record (for example, it added `editedBy`),
the ack has the server `document`. The ledger then:

1. Takes the acked document as the new base of the record.
2. Applies again each change that still waits, on that base.
3. Gives the result to the store.

So a later local change is not lost, and the store shows the server fields.

## Reject: roll back

The server answers `reject` with a 4xx `status` and JSON:API `errors`:

```json
{
  "type": "reject",
  "ref": "w7",
  "status": 422,
  "errors": [
    { "status": "422", "title": "Invalid", "source": { "pointer": "/data/attributes/title" } }
  ]
}
```

- The change rolls back. The store shows the base with the other waiting changes.
- The error goes in `errors` of the sync state (the `errors` of the Ember service).
- The write goes to the dead letters. Read [The offline queue](offline-queue.md).

A write error with the code `forbidden`, `invalid-message` or `too-large` is also a reject (403,
400 or 413), because a retry cannot fix it. Other errors are network errors, and the queue tries
again.

## Feed ops during a change

The ledger keeps a base only for the records with a change that waits. It reads the base from the
store (`peek`) before the first local change of a record. A feed op of such a record changes the
base, and the ledger applies the waiting changes again on it. A feed op of another record goes to
the store as it is.

## Temporary ids

When the server makes the ids, give a new record a temporary id:

```ts
import { tempId } from '@dovetail-ts/core'

const id = tempId()
```

When the ack document has the same type and another id, the ledger and the queue change the
temporary id to the server id in each waiting write. `tempIdMapping` and `remapOp` do this work,
and are exported too.

## Each tab shows each write

The server does not feed a write back to the connection that sent it. When the leader tab sends
the write of another tab, each tab applies the ack (the ack document, or else the op) as a server
op. So all tabs show the write.

## The ledger without the sync client

`OptimisticLedger` takes a `StoreSink`. `apply(id, op)`, `ack(id, document?)`, `reject(id,
status, errors)`, `receive(op)` and `discard(id)` are its calls. The sync client calls them for
you.

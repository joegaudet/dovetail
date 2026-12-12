# Step 4: offline writes

A write in Dovetail is optimistic. The change shows in the store at once, and the write goes in a
queue in IndexedDB. The queue sends it when the connection is open. A write made offline waits in
the queue, also after a reload.

## Add a note

`dovetail.write(room, op)` applies the op at once and puts it in the queue. It resolves with the
id of the write when the write is in the queue, not when the server acks it.

```gts
// app/components/new-note.gts
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import { Button, Input, Label } from '@ember-joinery/ember'
import type { DovetailService } from '@dovetail-ts/ember'

export default class NewNote extends Component {
  @service declare dovetail: DovetailService

  save = (event: SubmitEvent) => {
    event.preventDefault()
    const form = event.target as HTMLFormElement
    const title = String(new FormData(form).get('title') ?? '')
    void this.dovetail.write('notes', {
      op: 'upsert',
      document: { data: { type: 'note', id: crypto.randomUUID(), attributes: { title } } },
    })
    form.reset()
  }

  <template>
    <form {{on 'submit' this.save}}>
      <Label>Title <Input name='title' /></Label>
      <Button type='submit'>Add note</Button>
    </form>
  </template>
}
```

The client makes the id, so the record has its final id at once. If your server makes the ids,
give a temporary id from `tempId()` of `@dovetail-ts/core`. When the ack has the same type and
another id, Dovetail changes the id in each write that waits. Read
[Optimistic updates](../features/optimistic-updates.md).

## Show the state of the queue

Put the three status components in the header of the app:

```gts
// app/components/sync-bar.gts
import { ConnectionBadge, DeadLetters, SyncStatus } from '@dovetail-ts/ember'

<template>
  <ConnectionBadge />
  <SyncStatus />
  <DeadLetters />
</template>
```

| Component         | What it shows                                                          |
| ----------------- | ---------------------------------------------------------------------- |
| `ConnectionBadge` | `Online`, `Reconnecting`, or `Offline · 3 queued`.                     |
| `SyncStatus`      | `Saved`, `Syncing 3 changes`, or `Offline: 3 changes wait`.            |
| `DeadLetters`     | Each write that the server refused, with a Retry and a Discard button. |

## Try it offline

1. Open the app, and turn off the network in the developer tools of the browser.
2. Add two notes. They show in the list at once. The badge shows `Offline · 2 queued`.
3. Reload the page. The writes are still in the queue. At the start, the sync client applies each
   queued write to the store again, so the notes still show.
4. Turn on the network. The queue sends the writes in order, and the badge shows `Online`.

Open the app in two tabs. One tab is the leader: it holds a Web Lock and sends the queue. The
other tabs send their writes to the queue and get each answer over a `BroadcastChannel`. So each
tab shows each write.

## Refused writes go to the dead letters

The server of step 1 refuses a note with an empty title (status 422). Add a note with no title:

- The note shows at once, and then it goes away: the change rolls back.
- `DeadLetters` shows `Save note …` with the reason `The title is empty`.
- **Retry** applies the change again and sends the write again. **Discard** removes it, and also
  each later write that depends on it. Their changes roll back.

A network error is not a refusal. The queue sends the write again later, with a backoff and
jitter.

Next: [co-edit](co-edit.md). For the details, read
[The offline queue and tabs](../features/offline-queue.md).

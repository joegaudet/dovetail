# Step 7: notifications

When Ben comments on a note, Ana gets a notification: a toast, a new item in her inbox, and a line
in the activity feed of the note. All three come from one notification stream.

## Send a notification from the server

A comment thread is in the CRDT document, and the server does not read the document. So the
client also writes a `comment` record, and the server notifies the other users. Add this branch to
`handleWrite` of step 1, after the check of one record and before the check of the type:

```ts
if (data.type === 'comment' && user) {
  const noteId = String(data.attributes?.['noteId'])
  for (const other of Object.values(USERS)) {
    if (other.id === user.id) continue
    await server.notify(other.id, {
      verb: 'commented',
      actor: { type: 'user', id: user.id },
      target: { type: 'note', id: noteId },
      attributes: { body: data.attributes?.['body'] ?? '' },
    })
  }
  return { ok: true }
}
```

Make `handleWrite` an `async` function for this. `server.notify(userId, payload)` makes a
`notification` resource, stores it, and sends it on the store feed of the room `user:<id>`.

In `NoteBody` of step 5, add `@service declare dovetail: DovetailService`, and write the record
after the thread:

```ts
comment = (features: Dovetail, event: SubmitEvent) => {
  event.preventDefault()
  const form = event.target as HTMLFormElement
  const body = String(new FormData(form).get('comment') ?? '')
  features.threads.create(body)
  void this.dovetail.write('notes', {
    op: 'upsert',
    document: {
      data: {
        type: 'comment',
        id: crypto.randomUUID(),
        attributes: { noteId: this.args.noteId, body },
      },
    },
  })
  form.reset()
}
```

The server acks the write with no document, so it feeds the `comment` record to the other members
of `notes`. Give the store a schema for the `comment` type too.

## Make the inbox

The inbox keeps the notifications. Make it before you configure the service, and give its sink to
the service. Then connect it: it joins `user:<id>` and loads the first page over HTTP.

```ts
// app/routes/application.ts
import { NotificationInbox } from '@dovetail-ts/notifications'

export default class ApplicationRoute extends Route {
  @service declare dovetail: DovetailService
  @service declare store: Store

  inbox = new NotificationInbox({
    userId: ANA.id,
    url: '/dovetail',
    getToken: () => 'ana-token',
    describe: item => `${item.actor.id} ${item.verb} on note ${item.target.id}`,
  })

  async beforeModel() {
    await this.dovetail.configure({
      transport: () => new WebSocketTransport({ url: `ws://${location.host}/dovetail/ws` }),
      getToken: () => 'ana-token',
      user: ANA,
      sink: this.inbox.sink(storeSink(this.store)),
    })
    const sync = this.dovetail.sync
    if (sync) this.inbox.connect(sync)
  }

  model() {
    return { inbox: this.inbox, sync: this.dovetail.sync }
  }
}
```

- `url` is the base of the HTTP routes. The inbox sends `GET /dovetail/notifications` and
  `POST /dovetail/notifications/read-all`, with `Authorization: Bearer <token>`.
- The sink must be the sink of the inbox. The server does not send the feed of a write back to
  its sender, so the inbox sees its own "mark as read" only through the ledger and the sink.

## Show the inbox and the toasts

```gts
// app/templates/application.gts
import { Toaster } from '@ember-joinery/ember'
import { Inbox, InboxButton, ToastBridge } from '@dovetail-ts/notifications'

<template>
  <InboxButton @inbox={{@model.inbox}} />
  <Inbox @inbox={{@model.inbox}} />
  <Toaster />
  <ToastBridge @inbox={{@model.inbox}} @client={{@model.sync}} />
  {{outlet}}
</template>
```

- `InboxButton` is a Joinery button with the unread count. Open the inbox from its click handler.
- `Inbox` has the Unread and All tabs, Mark as read, Archive, Mark all as read and Load more.
  Mark as read and Archive are optimistic writes, so they work offline. All open tabs show the
  same unread count.
- `ToastBridge` shows each new notification in the Joinery `Toaster`. It also shows the sync
  events: offline, back online, a dead letter and a rollback. `@mute` takes verbs and sync events
  that make no toast.

## Add an activity feed to the note

`ActivityFeed` groups the events of one actor and one verb in a short time ("ben commented 3
times"). `notificationActivity(items)` makes events from the notifications, and `@scope` keeps the
events of one note:

```gts
// app/components/note-page.gts: give it the inbox as @inbox
import { hash } from '@ember/helper'
import { ActivityFeed, notificationActivity } from '@dovetail-ts/notifications'

<template>
  <ActivityFeed
    @events={{notificationActivity @inbox.items}}
    @scope={{hash type='note' id=@noteId}}
  />
</template>
```

The edits of the local user can go in a feed too. `createDovetail` of `@dovetail-ts/tiptap` takes
`onActivity`: give it `log.add` of an `ActivityLog`, and give `log.events` to the feed.
`<Dovetail::Editor>` does not take `onActivity`, so this needs an editor of your own. Read
[Tiptap co-edit](../features/tiptap.md).

## The end

Open the app as Ana in one browser and as Ben in another browser. Ben comments on a note. Ana
gets a toast, the unread count of her inbox goes up, and the feed of the note shows the comment.

For the details, read [Notifications](../features/notifications.md).

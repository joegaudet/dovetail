# Step 5: co-edit the body

The title of a note is a store record. The body is a CRDT document: two people can type in it at
the same time, and both changes stay. `<Dovetail::Editor>` is a Tiptap editor on a Yjs document of
a room, with the carets of the other people.

## Add the editor

The editor has its own entry, `@dovetail-ts/ember/editor`, so an app that does not use it does
not load Tiptap and Yjs.

```gts
// app/components/note-body.gts
import Component from '@glimmer/component'
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { Button, Input, Label } from '@ember-joinery/ember'
import { Editor } from '@dovetail-ts/ember/editor'
import type { Dovetail } from '@dovetail-ts/tiptap'

interface NoteBodySignature {
  Args: { noteId: string }
}

export default class NoteBody extends Component<NoteBodySignature> {
  get room() {
    return `note:${this.args.noteId}`
  }

  comment = (features: Dovetail, event: SubmitEvent) => {
    event.preventDefault()
    const form = event.target as HTMLFormElement
    features.threads.create(String(new FormData(form).get('comment') ?? ''))
    form.reset()
  }

  <template>
    <Editor @room={{this.room}} @label='Body' as |editor|>
      <Button @variant='outline' type='button' {{on 'click' editor.features.undo}}>Undo</Button>
      <Button @variant='outline' type='button' {{on 'click' editor.features.redo}}>Redo</Button>
      <Button
        @variant='outline'
        type='button'
        {{on 'click' (fn editor.features.versions.create 'Draft')}}
      >Keep a version</Button>
      <form {{on 'submit' (fn this.comment editor.features)}}>
        <Label>Comment on the selection <Input name='comment' /></Label>
        <Button type='submit'>Comment</Button>
      </form>
    </Editor>
  </template>
}
```

With `@room`, the editor gets the document from the service (`dovetail.doc`) with the Yjs engine,
and the presence of the room. It yields `presence`, `features` and `editor` (the Tiptap editor,
when the session starts). To add Tiptap extensions of your app, give them in `@extensions`: read
[Tiptap co-edit](../features/tiptap.md).

## What the editor does

- **Sync.** A `DocSession` sends `doc-sync` after each join, and each local update as a
  `doc-update`. The server relays the bytes and keeps them. It does not read them.
- **Offline.** Each local update goes to IndexedDB first. After a reconnect, the session sends
  the stored updates again, and clears them only when a `ping` comes back. CRDT updates merge in
  any order, so the edits of an offline user and of an online user both stay.
- **State.** `data-state` of the editor is `loading` until the session starts, then `syncing`,
  and `synced` when the server has each local change.
- **Carets.** The editor shows the caret and the selection of each peer, with the name and the
  color of the `user` of the service.

## Undo, comments and versions

`editor.features` is the `Dovetail` object of `@dovetail-ts/tiptap`:

- `undo()` and `redo()` change only the edits of this user. The edits of Ben stay when Ana
  presses Undo.
- `threads.create(body)` starts a comment thread on the selection. Select some text first. The
  anchor follows the edits of all users. `threads.reply`, `resolve` and `reopen` change a thread.
- `threads.edit(commentId, body)` changes a comment, and `threads.remove(commentId)` removes it.
  A removed comment stays in its thread with an empty body and `deleted: true`.
  `threads.removeThread(threadId)` removes a thread. These methods do not check the author: show
  the controls only for the comments of the user, and check the thread data on the server.
- `versions.create(name)` keeps the content now as a version. `versions.list()` gives the
  timeline. `versions.preview(id)` gives the content of a version as Tiptap JSON, and
  `versions.restore(id)` makes the content equal to it, as an edit of this user.

The threads and the versions are in the document, so each peer sees them. `threads.list()` and
`versions.list()` are not tracked. Call them in a listener of `threads.subscribe` or
`versions.subscribe`, and keep the result in a tracked field.

The editor gives each open thread the `dovetail-comment` class. Give it a style:

```css
.dovetail-comment {
  background: rgb(250 204 21 / 0.35);
}
```

Next: [presence](presence.md). For the details, read [Tiptap co-edit](../features/tiptap.md)
and [CRDT engines](../features/crdt-engines.md).

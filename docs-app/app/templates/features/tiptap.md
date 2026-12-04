# Tiptap co-edit

`@dovetail-ts/tiptap` adds co-edit to a Tiptap 3 editor: collaboration, remote carets, per-user
undo, version history, comment threads and activity events. It works on each `DocEngine` that
has a binding. Tiptap's own comments and history extensions are paid cloud features. Dovetail
builds its own on the `DocEngine` interface.

## The editor component

In Ember, `<Dovetail::Editor>` of `@dovetail-ts/ember/editor` does all of this for you:

```gts
import { Editor } from '@dovetail-ts/ember/editor'

<template>
  <Editor @room='note:1' @label='Note' as |editor|>
    <Dovetail::AvatarStack @presence={{editor.presence}} />
  </Editor>
</template>
```

| Argument   | Default          | What it does                                                 |
| ---------- | ---------------- | ------------------------------------------------------------ |
| `@room`    | none             | The room. The editor gets the document from the service.     |
| `@engine`  | the Yjs engine   | The engine of the document of `@room`.                       |
| `@doc`     | none             | A `LiveDoc` of your own, in place of `@room`. Needs `@user`. |
| `@user`    | the service user | The local user of the carets.                                |
| `@binding` | `yjsBinding`     | The binding of the engine.                                   |
| `@label`   | `Document`       | The accessible name of the text box.                         |

It yields `presence` (the presence of the room) and `features` (the `Dovetail` object below).
`data-state` is `loading` until the doc session starts, then `syncing`, and `synced` when the
server has each local change.

## Add it to an editor of your own

```ts
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { createDovetail } from '@dovetail-ts/tiptap'
import { yjsBinding } from '@dovetail-ts/tiptap/yjs'

const handle = yjsEngine().create()
const dovetail = createDovetail({
  handle,
  binding: yjsBinding,
  user: { id: 'u1', name: 'Ann', color: '#ff6b00' },
  onActivity: event => log.add(event),
})

const editor = new Editor({
  element,
  // The CRDT has its own undo, so turn off the undo of StarterKit.
  extensions: [StarterKit.configure({ undoRedo: false }), dovetail.extension],
})
```

Make one `createDovetail` for each editor. The package does not send messages: sync `handle`
with a `DocSession` of `@dovetail-ts/core`, or with a hosted adapter.

## The features

| Feature         | API                                                                              |
| --------------- | -------------------------------------------------------------------------------- |
| Collaboration   | The content of the editor is in the `default` root type of the document.         |
| Remote carets   | The caret and the selection of each peer, with the name and color of `user`.     |
| Per-user undo   | `dovetail.undo()` and `dovetail.redo()` change only the edits of this user.      |
| Version history | `dovetail.versions`: `create`, `list`, `preview`, `restore`, `subscribe`.        |
| Comment threads | `dovetail.threads`: `create`, `reply`, `resolve`, `reopen`, `list`, `subscribe`. |
| Activity events | `onActivity` gets `edited`, `commented` and `restored` events.                   |

### Version history

- `versions.create(name?)` keeps the content now as a version. The versions are in the
  document, so each peer sees them.
- `versions.list()` gives the timeline, the oldest version first.
- `versions.preview(id)` gives the content of a version as Tiptap JSON. The document does not
  change. Show it in a second editor with `editable: false`.
- `versions.restore(id)` makes the content equal to the version, as an edit of this user. The
  anchors of threads in text that did not change stay.

### Comment threads

- `threads.create(body)` starts a thread on the selection of the editor. Select some text first.
- The anchor of a thread follows the edits of all users. `threads.list()` gives `from` and `to`,
  the positions of the anchor now. They are null when the editor cannot find the anchor.
- `threads.reply(id, body)`, `threads.resolve(id)` and `threads.reopen(id)` change a thread.
  Each reply has its own key in the document, so two replies at the same time both stay.
- `threads.subscribe(listener)` tells you about each change, also the changes of peers.
- The editor shows each open thread with the `dovetail-comment` class and a `data-thread-id`
  attribute. Give the class a style.
- The author of a comment (`by`), and the name and color of a caret, come from the client of
  that user. They are client data, not a verified identity. A changed client can write any
  author or name. If the author must be true, make the server check it: the server
  `authorizeAwareness` hook checks the presence state, and your own server code must check the
  thread data.

### Activity events

Each event has a `verb`, an `actor` (the user id) and a `createdAt` date, as a notification has.

- `edited`: a local edit. At most one event in each minute.
- `commented`: a new thread or a reply, with `threadId` and `commentId`.
- `restored`: a restore of a version, with `versionId`.

Edits of peers do not make events. Each user sends the events of their own actions. Give
`log.add` of an `ActivityLog` (from `@dovetail-ts/notifications`) as `onActivity`, and show
`log.events` in `<Dovetail::ActivityFeed>`. `<Dovetail::Editor>` does not take `onActivity`.

## Capabilities

`dovetail.capabilities` is the `capabilities` object of the engine:

- No `tiptap`: `createDovetail` throws a `CapabilityError`.
- No `cursors`: the editor shows no remote carets.
- No `undo`: `undo()` and `redo()` do nothing and give `false`.
- No `history`: the `versions` methods throw a `CapabilityError`.
- No `commentAnchors`: the `threads` methods throw a `CapabilityError`.

The [capability matrix](crdt-engines.md) shows the features of each engine.

## Bindings

A binding (`EditorBinding`) connects the editor to the documents of one engine. Each binding has
its own entry, so an app installs only the libraries of its engine:

| Entry                      | Binding       | Install these peer dependencies                                                                                                |
| -------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `@dovetail-ts/tiptap/yjs`  | `yjsBinding`  | `@dovetail-ts/crdt-yjs`, `yjs`, `@tiptap/y-tiptap`, `@tiptap/extension-collaboration`, `@tiptap/extension-collaboration-caret` |
| `@dovetail-ts/tiptap/loro` | `loroBinding` | `@dovetail-ts/crdt-loro`, `loro-crdt`, `loro-prosemirror`                                                                      |

- The main entry `@dovetail-ts/tiptap` has no engine code. It needs only `@tiptap/core` and
  `@tiptap/pm`.
- `loroBinding` uses the sync, undo and caret plugins of `loro-prosemirror`. The plugins start
  after a timeout, so wait one task before the first edit. `loro-prosemirror` imports the
  `prosemirror-*` packages, not `@tiptap/pm`. Make sure that the app has one copy of each, or
  ProseMirror gives "Applying a mismatched transaction".
- Automerge has no binding: `@automerge/prosemirror` makes its own schema, and it cannot use the
  schema of a Tiptap editor.

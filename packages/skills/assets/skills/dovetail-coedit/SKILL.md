---
name: dovetail-coedit
description: Add live co-edit to a Tiptap 3 editor with Dovetail (@dovetail-ts/tiptap and the Yjs, Loro or Automerge engines). Use when you add Dovetail::Editor or createDovetail, choose a CRDT engine, or add remote carets, per-user undo, versions or comment threads.
---

# Co-edit with Tiptap

`@dovetail-ts/tiptap` adds collaboration, remote carets, per-user undo, version history,
comment threads and activity events to a Tiptap 3 editor. It does not use the paid Tiptap cloud
extensions. It works on each `DocEngine` that has a binding.

Full guide: https://ember-workbench.dev/dovetail/guide/features/tiptap.md

## The editor component (Ember)

```gts
import { on } from '@ember/modifier'
import { fn } from '@ember/helper'
import { Editor } from '@dovetail-ts/ember/editor'
import { AvatarStack } from '@dovetail-ts/ember'

<template>
  <Editor @room='note:1' @label='Note' as |editor|>
    <AvatarStack @presence={{editor.presence}} />
    <button type='button' {{on 'click' (fn editor.features.versions.create 'Draft')}}>
      Keep a version
    </button>
  </Editor>
</template>
```

| Argument   | Default          | What it does                                                 |
| ---------- | ---------------- | ------------------------------------------------------------ |
| `@room`    | none             | The room. The editor gets the document from the service.     |
| `@engine`  | the Yjs engine   | The engine of the document of `@room`.                       |
| `@binding` | `yjsBinding`     | The binding of the engine. Change it with `@engine`.         |
| `@doc`     | none             | A `LiveDoc` of your own, in place of `@room`. Needs `@user`. |
| `@user`    | the service user | The local user of the carets.                                |
| `@label`   | `Document`       | The accessible name of the text box.                         |

- Configure the `dovetail` service first (the `dovetail` skill).
- It yields `presence`, `features` (`threads`, `versions`, `undo`, `redo`) and `editor` (the
  Tiptap editor, undefined until the doc session starts).
- `@extensions` adds Tiptap extensions after StarterKit and Dovetail. Do not give an extension
  with the name of an extension of StarterKit or of Dovetail. Give the same list on each render.
- `data-state` is `loading` until the doc session starts, then `syncing`, then `synced` when
  the server has each local change.
- In code, `dovetail.doc(owner, room, engine, { doc })` gives a `LiveDoc`. The default document
  name is `body`. Call `doc()` before `presence()` for the same room, because a room has one
  awareness.

## An editor of your own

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

- Make one `createDovetail` for each editor.
- Set `undoRedo: false` on StarterKit. Two undo stacks break per-user undo.
- The package sends no messages. Sync `handle` with a `DocSession` of `@dovetail-ts/core`, or
  with a hosted adapter.
- Give a `#rrggbb` color. The Yjs carets accept only that form.

## Pick an engine

| Feature         | Yjs (`@dovetail-ts/crdt-yjs`) | Loro (`@dovetail-ts/crdt-loro`)   | Automerge (`@dovetail-ts/crdt-automerge`) |
| --------------- | ----------------------------- | --------------------------------- | ----------------------------------------- |
| Tiptap binding  | Yes (`yjsBinding`)            | Yes (`loroBinding`)               | No                                        |
| Remote carets   | Yes                           | Yes                               | No                                        |
| Per-user undo   | Yes, by origin                | Local changes only, not by origin | No                                        |
| Version history | Yes (snapshots)               | Yes (frontiers)                   | Engine API only                           |
| Comment anchors | Yes (relative positions)      | Yes (Loro cursors)                | Engine API only                           |

- Use Yjs unless you have a reason. It is the reference engine and has all features.
- The hosted adapters (Hocuspocus, Liveblocks, PartyKit) sync Yjs only.
- Loro: `loroBinding` comes from `@dovetail-ts/tiptap/loro`. Install `loro-crdt` and
  `loro-prosemirror`. Start a new document on one peer only, and load it on the other peers
  before they start an editor. Wait one task before the first edit. Make sure that the app has
  one copy of each `prosemirror-*` package, or ProseMirror gives "Applying a mismatched
  transaction".
- Automerge: there is no Tiptap binding. `createDovetail` throws a `CapabilityError`. Use it for
  non-editor documents through the `DocHandle` API.

```gts
import { loroEngine } from '@dovetail-ts/crdt-loro'
import { loroBinding } from '@dovetail-ts/tiptap/loro'
import { Editor } from '@dovetail-ts/ember/editor'

const engine = loroEngine()

<template><Editor @room='note:1' @engine={{engine}} @binding={{loroBinding}} /></template>
```

## Capabilities

`engine.capabilities` and `dovetail.capabilities` have the fields `tiptap`, `cursors`, `undo`,
`history`, `commentAnchors`, `sheet` and `code`. Check a field before you show a feature:

- No `tiptap`: `createDovetail` throws a `CapabilityError`.
- No `cursors`: the editor shows no remote carets.
- No `undo`: `undo()` and `redo()` do nothing and give `false`.
- No `history`: the `versions` methods throw a `CapabilityError`.
- No `commentAnchors`: the `threads` methods throw a `CapabilityError`.
- No `sheet`: `handle.list(name)` throws a `CapabilityError`. Only Yjs has it.
- No `code`: `handle.text(name)` throws a `CapabilityError`. Only Yjs has it.

`requireCapability(engine, name)` of `@dovetail-ts/crdt` throws when the engine does not have
the feature.

## Versions

- `versions.create(name?)` keeps the content now as a version. The versions are in the
  document, so each peer sees them. Each version adds the size of the content.
- `versions.list()` gives the timeline, the oldest first.
- `versions.preview(id)` gives the content as Tiptap JSON. Show it in a second editor with
  `editable: false`.
- `versions.restore(id)` makes the content equal to the version, as an edit of this user.

## Comment threads

- `threads.create(body)` starts a thread on the selection. Select some text first.
- `threads.reply(id, body)`, `threads.resolve(id)` and `threads.reopen(id)` change a thread.
- `threads.edit(commentId, body)` changes a comment and sets `editedAt`. It writes only the key
  of that comment, so other changes at the same time stay.
- `threads.remove(commentId)` keeps the record with an empty `body` and `deleted: true`, so the
  replies keep their place. `threads.removeThread(threadId)` removes a thread and its comments.
- `edit`, `remove` and `removeThread` do not check the author. Show the controls only for the
  comments of the user, and check the thread data on the server.
- `threads.list()` gives `from` and `to`, the anchor now. They are null when the anchor is gone.
- `threads.subscribe(listener)` tells you about each change, also from peers.
- An open thread has the `dovetail-comment` class and a `data-thread-id` attribute. Give the
  class a style.
- The author (`by`) is client data. Check it on the server when it must be true.

## Activity events

`onActivity` gets `edited` (at most one each minute), `commented`, `comment-edited`,
`comment-removed`, `thread-removed` and `restored` events of the local user. Give `log.add` of an
`ActivityLog` (`@dovetail-ts/notifications`), and show `log.events` in
`<Dovetail::ActivityFeed>`. `<Dovetail::Editor>` does not take `onActivity`.

## Offline

Local doc updates go to IndexedDB (`IndexedDBDocStorage`) and go to the server when the room is
joined again. The session clears them only after the server has them.

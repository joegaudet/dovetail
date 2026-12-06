# 0026: Additions for a knowledge base app

Status: proposed (2026-12-06)

## Context

A live knowledge base app uses Dovetail from npm. It needs features that Dovetail 1.0 does not
have:

- The users of the app must edit and remove their comments. The comment threads of
  `@dovetail-ts/tiptap` (ADR 0013) can only add a comment, and resolve or reopen a thread.
- The editor of the app needs more Tiptap extensions (for example, links to the pages of the
  knowledge base), and its code must read the selection and run commands. `<Dovetail::Editor>`
  (ADR 0018) has a fixed list of extensions, and it does not give its Tiptap editor to the app.

These are additions. They do not change a decision of an earlier ADR. They add to the comment
threads of ADR 0013 and to the editor of ADR 0018.

## Decisions

### Comment edit and remove (`@dovetail-ts/tiptap`)

- `threads.edit(commentId, body)` writes the comment again, with the new `body` and an
  `editedAt` date. It writes only the key `${threadId}/${commentId}` of that comment (ADR 0013).
  Thus a reply, or an edit of another comment, at the same time stays. When two users change one
  comment at the same time, the map keeps one of the two changes.
- `threads.remove(commentId)` is a soft delete. The record stays with an empty `body` and
  `deleted: true`. Thus the replies keep their place in the thread, and a reply at the same time
  stays. A removed comment cannot be edited. A second remove does nothing.
- `threads.removeThread(threadId)` removes each comment of the thread as `remove` does. Then it
  writes the thread record with `deleted: true`. `threads.list()` does not give a removed thread,
  the editor does not mark its anchor, and `resolve` and `reopen` throw for it. The thread record
  stays, as a comment record stays.
- `edit` and `remove` find a comment by its id in the `dovetail:comments` map. The id of a
  comment is unique in the document, so the methods do not need the id of the thread.
- Three new activity verbs: `comment-edited` and `comment-removed` (with `threadId` and
  `commentId`), and `thread-removed` (with `threadId`). They have the same fields as
  `commented`. A remove of a removed comment makes no event.
- The methods do not check the author. The `by` of a comment is client data (ADR 0025, C4), so a
  check on the client gives no security. The app shows the controls only for the comments of the
  user, and the server of the app checks the thread data.
- A remove is not an erase. The history of a Loro document keeps the old body, and the updates
  that a server keeps can also hold it.

### More extensions and the Tiptap editor (`<Dovetail::Editor>`)

- `@extensions` is a list of Tiptap extensions of the app. The editor adds them after
  StarterKit (without its undo) and the Dovetail extension. The first two stay fixed: an
  extension of the app cannot replace them, and the app must not give an extension with the name
  of an extension in them. Tiptap does not support two extensions with one name. An app that must
  change StarterKit makes an editor of its own with `createDovetail`.
- The editor does not check the names. A check must call `addExtensions` of the Dovetail
  extension one more time, and the Loro binding makes a caret store in that call.
- The block gets `editor`, the Tiptap editor, next to `presence` and `features`. It is a tracked
  field: undefined until the editor starts with the doc session (ADR 0020), then the editor. The
  modifier that makes the editor sets it.
- The modifier reads `@extensions`, so a new list makes a new Tiptap editor, as a new `@label`
  does.
- `EditorHarness.marked(id)` of `@dovetail-ts/test-support` gives the text of each element of the
  content with the `data-test-<id>` attribute, so a test can see the marks and the decorations of
  an extension.

## Consequences

- A 1.0 client does not know `deleted`. It shows a removed comment with an empty body, and it
  shows a removed thread and marks its anchor. Update all the clients of a document together.
- The document keeps the records of the removed comments and threads.
- The `verb` type of `ActivityEvent` has more values. An exhaustive `switch` of an app on the
  verb must add them.
- The Jig story `Dovetail/Editor/Extra extension` shows an extension of an app that marks each
  `[[Page]]` link. It uses only `@tiptap/core` and `@tiptap/pm`, because `test-app` has no other
  Tiptap extension package, and a new package changes the lockfile.
- The app can call each command of the Tiptap editor. A change of the content through it is an
  edit of the local user, as a change by the keyboard is.

---
'@dovetail-ts/tiptap': minor
'@dovetail-ts/skills': patch
---

Comment edit and remove. `threads.edit(commentId, body)` changes the body of a comment and sets `editedAt`. `threads.remove(commentId)` keeps the record with an empty body and `deleted: true`, so the replies keep their place. `threads.removeThread(threadId)` removes a thread and its comments. Each method writes only the keys of its comments, so the changes of peers at the same time stay. `onActivity` gets the new `comment-edited`, `comment-removed` and `thread-removed` events. The methods do not check the author: the app must check it on the server (ADR 0025). The `dovetail-coedit` skill shows the new methods.

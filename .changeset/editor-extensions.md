---
'@dovetail-ts/ember': minor
'@dovetail-ts/test-support': minor
'@dovetail-ts/skills': patch
---

`<Dovetail::Editor>` takes `@extensions`, a list of Tiptap extensions of the app. The editor adds them after StarterKit and the Dovetail extension, and they cannot replace these two. The block gets `editor`, the Tiptap editor, next to `presence` and `features`. It is undefined until the editor starts with the doc session. `EditorHarness.marked(id)` gives the text of each element of the content with the `data-test-<id>` attribute, for the marks and the decorations of an extension. The `dovetail-coedit` skill shows the new argument and the new yield.

---
'@dovetail-ts/crdt': major
'@dovetail-ts/crdt-yjs': major
'@dovetail-ts/crdt-loro': major
'@dovetail-ts/crdt-automerge': major
---

`DocHandle` gets `text(name)`, a plain text that merges character by character (`SharedText`),
and `EngineCapabilities` gets `code`. The Yjs engine has `code: true`, and `text(name)` is the
`Y.Text` of `handle.doc.getText(name)`, so a CodeMirror binding (y-codemirror.next) can use it
with `handle.yAwareness` for remote cursors. The Loro and Automerge engines have `code: false`,
and their `text` throws a `CapabilityError`. This is a breaking change for an engine that you
write: add `text` and `code` to it.

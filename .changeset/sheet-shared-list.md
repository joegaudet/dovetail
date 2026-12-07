---
'@dovetail-ts/crdt': major
'@dovetail-ts/crdt-yjs': major
'@dovetail-ts/crdt-loro': major
'@dovetail-ts/crdt-automerge': major
---

`DocHandle` gets `list(name)`, an ordered list of JSON values (`SharedList`), and
`EngineCapabilities` gets `sheet`. The Yjs engine has `sheet: true`. The Loro and Automerge
engines have `sheet: false`, and their `list` throws a `CapabilityError`. This is a breaking
change for an engine that you write: add `list` and `sheet` to it.

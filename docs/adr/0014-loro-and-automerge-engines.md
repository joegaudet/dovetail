# 0014: The Loro and Automerge engines, and the entries of the Tiptap bindings

Status: accepted under the autonomous mandate of the maintainer (2026-12-03). This accepts the change of the capability rule (see
"A capability without a binding" and the amendment in ADR 0002).

## Context

Milestone M6 adds `@dovetail-ts/crdt-loro` (`loro-crdt` 1.19) and `@dovetail-ts/crdt-automerge`
(`@automerge/automerge` 3.5). Each engine gives a feature only when a test proves it (ADR 0002).
The ProseMirror bindings are `loro-prosemirror` 0.4 and `@automerge/prosemirror` 0.2.

## Decision

### The Tiptap entries

- `@dovetail-ts/tiptap` has no engine code. Each binding has its own entry:
  `@dovetail-ts/tiptap/yjs` (`yjsBinding`) and `@dovetail-ts/tiptap/loro` (`loroBinding`).
  There is no `@dovetail-ts/tiptap/automerge` entry (see Automerge below).
- The engine libraries are optional peer dependencies of `@dovetail-ts/tiptap`, so an app that
  uses Loro only does not install Yjs. The package does not use `y-prosemirror` or
  `@automerge/prosemirror` now. This replaces the last consequence of ADR 0013.

### Loro

- Versions use the native history: a version keeps the frontiers of the document in
  `dovetail:versions`. `open` uses `forkAt`. `restore` applies the diff back to the frontiers,
  without the `dovetail:` maps, so the threads and the versions stay. We do not use
  `revertTo`, because it also reverts the threads and the versions.
- Comment anchors are Loro cursors.
- Undo is the `UndoManager` of Loro. It tracks the local changes of one document and never the
  merged changes of peers, so one document of one user gives per-user undo. It cannot filter
  the local changes by origin: `undoScope(origin)` does not use `origin`. The shared maps commit
  with an origin that starts with `dovetail:`, and the undo does not track them.
- The undo of the edit that makes the text container of a paragraph removes that container, so
  it also removes the text that peers wrote in it later. This is how `loro-prosemirror` keeps
  text.
- The Tiptap binding uses the sync, undo and caret plugins of `loro-prosemirror`. It copies two
  functions of `loro-prosemirror` (`absolutePositionToCursor` and `cursorToAbsolutePosition`,
  MIT license), because the package does not export them.
- The carets of `loro-prosemirror` use a `CursorEphemeralStore`. The binding puts the bytes of
  each local store update in the awareness field `loroCursor`, and applies the bytes of peers to
  the store. A caret of a peer that leaves stays until the store timeout (30 seconds).
- The sync plugin starts on a timeout. When the document is empty, it makes the root of the
  content. Two empty documents that both make the root make two roots, and one of them is lost.
  So only one peer starts a new document. The other peers load its snapshot or its updates
  before they start an editor.
- Loro can send the events of an import after the call that made it. The handle finds the
  origin of an event from the last import or from the tag of the last commit.

### Automerge

- `@automerge/prosemirror` makes its own ProseMirror schema from a `SchemaAdapter`. A Tiptap
  editor makes its schema from its extensions, and nodes of two schemas do not mix. A spike put
  the adapter on the Tiptap schema (with the extra nodes and attributes of the adapter). Plain
  text synced, but blocks and marks lost, doubled or changed content between two editors. So
  Automerge has no Tiptap binding: `tiptap` and `cursors` are false.
- Automerge has no undo manager, so `undo` is false.
- Versions use the native history: a version keeps the heads of the document. `open` uses
  `view`. `restore` changes each content root key to its value at the heads.
- Comment anchors are Automerge cursors in a text root key.
- A shared map keeps each key in its own root key (`${name}/${key}`). Two peers that make the
  same map object at the same time conflict, and Automerge keeps one object only.
- The state vector is the heads. A peer sends the changes after the heads that it has.

### A capability without a binding

ADR 0002 and the comment of `EngineCapabilities` say that an engine gives a feature only when
its ProseMirror binding supports it. This ADR changes that rule: a capability that a test of
the engine API proves can be true without a binding. So Automerge has `history` and
`commentAnchors`, but not `tiptap`. `@dovetail-ts/tiptap` checks `tiptap` first, so an editor
never uses them. This change waits for the agreement of the maintainer. Without it, set
`history` and `commentAnchors` of Automerge to false.

### Shared tests

`packages/crdt/tests/engine-suite.ts` has the tests of each engine. The Yjs, Loro and
Automerge packages run it.

## Consequences

- The capability matrix in `docs/plan.md` and in the engine READMEs shows the proven result.
- Automerge documents work with the store, the sync and the awareness, but not with Tiptap.
  Add a binding when `@automerge/prosemirror` can use the schema of the editor.
- `JsonAwareness` is in both engine packages. Move it to `@dovetail-ts/crdt` when the
  maintainer agrees.

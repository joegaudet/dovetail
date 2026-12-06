# 0013: The Tiptap binding, and comments and versions in the document

Status: accepted (2026-12-03)

## Context

Milestone M3 adds the `DocEngine` interface, the Yjs engine and the Tiptap extensions. The plan
names `y-prosemirror` for Yjs. Tiptap 3 (`@tiptap/extension-collaboration` and
`@tiptap/extension-collaboration-caret` 3.35) uses `@tiptap/y-tiptap`, a fork of
`y-prosemirror`. The two packages have different plugin keys, so the plugins of one package do
not see the state of the other.

## Decision

- The Yjs binding uses the Tiptap extensions and `@tiptap/y-tiptap`. It does not use
  `y-prosemirror`. `@dovetail-ts/crdt-yjs` does not use an editor package.
- The bindings are in `@dovetail-ts/tiptap`. An `EditorBinding` gives the Tiptap extensions,
  the comment anchors and the content of a version for one engine. The Loro and Automerge
  bindings go in the same package.
- `createDovetail()` makes the features for one editor. It checks `engine.capabilities`. A
  missing feature gives a `CapabilityError`, or does nothing when that is safe (carets, undo).
- `DocHandle.map(name)` gives a map of JSON values in the document. The comment threads are in
  `dovetail:threads` and the comments in `dovetail:comments`. Each comment has its own key, so
  two replies at the same time both stay.
- A version keeps a copy of the content root types in the `dovetail:versions` map. The copy
  does not hold the threads or the versions. We do not use `Y.snapshot`, because it needs
  `gc: false` on each peer.
- The editor restores a version with `setContent`. The binding changes only the nodes that are
  different, so the anchors in the same text stay. `DocVersions.restore` (without an editor)
  replaces the content root types, so it does not keep anchors.
- The awareness of a document uses the ids and the JSON states of the `awareness` message. The
  Yjs engine keeps the remote states in the y-protocols awareness under negative ids.

## Consequences

- `y-prosemirror` is still a dependency of `@dovetail-ts/tiptap`, but no code uses it. Remove it
  when the maintainer agrees to a change of the lockfile.
- Each version adds the size of the content to the document.
- `@dovetail-ts/tiptap` depends on `@dovetail-ts/crdt-yjs`, `yjs` and `@tiptap/y-tiptap`.

Changed by ADR 0025: the author of a comment and the name of a caret are client data, and the Loro
caret checks the color before it uses it.

Added to by ADR 0026: `threads.edit`, `threads.remove` (a soft delete) and `threads.removeThread`.

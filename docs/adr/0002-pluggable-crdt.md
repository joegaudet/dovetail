# 0002: A pluggable CRDT engine

Status: accepted (2026-12-03)

## Decision

The `DocEngine` interface hides the CRDT engine. Yjs, Loro and Automerge ship in 1.0. Yjs is
the reference engine. Loro and Automerge give a feature only when their ProseMirror binding
supports it. The guide shows a capability matrix that tests prove.

## Consequences

We do not promise parity between engines. A hosted provider that supports one engine only
(Hocuspocus supports Yjs) refuses other engines with a clear error.

## Amendment (2026-12-03)

A capability describes the engine API, not only the editor binding. An engine reports a
feature when tests of its `DocEngine` API prove the feature. The `tiptap` capability tells if an
editor binding exists, and `createDovetail` checks it first. Automerge thus reports `history`
and `commentAnchors`, but not `tiptap`. ADR 0014 has the details.

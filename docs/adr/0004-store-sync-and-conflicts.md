# 0004: Store sync with JSON:API and rebase

Status: accepted (2026-12-03)

## Decision

The server pushes JSON:API documents and delete operations. The client upserts them with
`store.push`, and Millwork codecs apply. Local changes apply at once in an optimistic ledger.
On an ack, pending changes rebase on the new server state. On a reject, the change rolls back
and the UI shows the error.

## Consequences

Store records do not use CRDTs. Only documents (Tiptap content and shared state) use them.

# 0009: Notifications on the store feed

Status: accepted (2026-12-03)

## Context

The user added notifications to the requirements: toasts, an in-app inbox and activity
feeds. Joinery already has a `Toaster` component.

## Decision

A notification is a JSON:API `notification` resource. It goes to a per-user room on the
store feed, so it enters WarpDrive like any other record. One stream feeds three surfaces:

- A toast bridge that shows notifications and sync events in the Joinery `Toaster`.
- An inbox with an unread count, read state, archive and pages of older items. Read state
  is optimistic and uses the offline queue.
- Activity feeds for a scope (record, room, document or team), with groups of similar events.

The Node server and the Rails gems have a `notify(user, payload)` API.

## Consequences

Dovetail does not make its own toast component. Email delivery is not in scope.

Changed by ADR 0025: the inbox adds a notification only from the feed of the per-user room, and a
mark read or an archive sends only the fields that change. Changed by ADR 0024: a notification goes
only to a per-user room, and the server sets each time only when it is null.

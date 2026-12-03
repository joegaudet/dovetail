# Tutorial: a shared notes app

This tutorial builds a small shared notes app, one step at a time. Two people open the app in two
browsers. Each one sees the notes of the other at once, writes offline, co-edits the body of a
note, sees who is there, and gets a notification when the other person comments.

## What you build

| Step                                | What the app gets                                                     |
| ----------------------------------- | --------------------------------------------------------------------- |
| [The server](server.md)             | A Node server with the Dovetail routes and a small notes API.         |
| [The client](client.md)             | The `dovetail` service, connected to the server.                      |
| [Live records](live-records.md)     | Notes that other people change show in the store at once.             |
| [Offline writes](offline-writes.md) | Optimistic writes, the offline queue and the dead letters.            |
| [Co-edit](co-edit.md)               | A Tiptap editor for the body, with carets, comments and versions.     |
| [Presence](presence.md)             | An avatar stack, typing, live cursors, a connection badge and status. |
| [Notifications](notifications.md)   | An inbox, toasts and an activity feed for each note.                  |

## Before you start

You need:

- An Ember app on ember-source 6.12 or later, with a WarpDrive store service.
- Node 22 or later for the server.
- The Joinery components and styles in the app.

Install the packages of the tutorial in the Ember app:

```bash
pnpm add @dovetail-ts/core @dovetail-ts/warp-drive @dovetail-ts/ember \
  @dovetail-ts/transport-ws @dovetail-ts/notifications
pnpm add yjs @tiptap/core @tiptap/pm @tiptap/starter-kit @tiptap/y-tiptap \
  @tiptap/extension-collaboration @tiptap/extension-collaboration-caret
```

## The rooms of the app

Dovetail sends each change to a room. The notes app uses these rooms:

- `notes`: the note records. Each client subscribes to it, and each write goes to it.
- `note:<id>`: the body document of one note, and the presence of the people on that note.
- `user:<id>`: the notifications of one user. Dovetail makes this room for you.

Start with [the server](server.md).

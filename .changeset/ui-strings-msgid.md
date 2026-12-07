---
'@dovetail-ts/ember': patch
'@dovetail-ts/notifications': patch
'@dovetail-ts/test-support': patch
---

Show the built-in strings through a msgid translator.

- Each string that the components show is now in `messages`, in the msgid shape (`id`, `message`, `plural`). The packages export it from the root and from `./messages`.
- When the app registers a translator as `translator:main`, the components and the toast bridge show its text. Without a translator, they show English, as before.
- `connectionLabel`, `syncStatus`, `typingText`, `describeWrite`, `describeError` and `bridgeToasts` take an optional translate function.
- `InboxHarness` finds the Unread and All tabs by a test id, so it works with a translator.
- The packages now depend on `msgid` (`^1.0.0`) for the `Message` and `Translator` types and for `format()`.

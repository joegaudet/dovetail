---
'@dovetail-ts/ember': patch
'@dovetail-ts/notifications': patch
'@dovetail-ts/test-support': patch
'@dovetail-ts/skills': patch
---

Show the built-in strings through a msgid translator.

- Each string that the components show is now in `messages`, in the msgid shape (`id`, `message`, `plural`). The packages export it from the root and from `./messages`.
- When the app registers a translator as `translator:main`, the components and the toast bridge show its text. Without a translator, they show English, as before.
- `connectionLabel`, `syncStatus`, `typingText`, `describeWrite`, `describeError` and `bridgeToasts` take an optional translate function.
- `InboxHarness` finds the Unread and All tabs by a test id, so it works with a translator.
- The packages follow the msgid contract: they declare the `Message` and `Translator` types and format English themselves. They have no runtime dependency on `msgid`.
- `@dovetail-ts/test-support` has a `StringsHarness` that finds built-in strings that did not go through the msgid pseudo-locale translator.
- The `dovetail-testing` skill lists `StringsHarness`.

# @dovetail-ts/neon

The Neon Realtime adapter. It will be a store feed.

Part of [Dovetail](https://ember-workbench.dev/dovetail/). Not released yet.

## Status: it waits for Dovetail 1.1

Neon Realtime is in beta. The Neon documentation says that its transport protocol is not stable
yet. Its client is `@neon/realtime` 0.1, and Dovetail does not install it. Thus this package
supports no kind in 1.0, and it is a private package: it is not on npm in 1.0. `kinds` is an
empty list.

In 1.1, the package will push the changes of a Neon live query into a `StoreSink`. It will use
the same row mapper as `@dovetail-ts/supabase`. ADR 0017 has the details.

| Kind        | Supported |
| ----------- | --------- |
| `StoreFeed` | No (1.1)  |
| `DocSync`   | No        |
| `Presence`  | No        |

Until then, use `@dovetail-ts/supabase`, the Dovetail server or the Rails gem for a store feed.

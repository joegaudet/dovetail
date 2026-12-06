---
'@dovetail-ts/core': patch
'@dovetail-ts/inspector': patch
'@dovetail-ts/test-support': patch
---

Accept Switchyard 0.8 and Harnessed 0.11. An app on these versions now gets one copy of each.

- `@dovetail-ts/core` accepts `@switchyard-ts/core` at `>=0.5.0 <0.9.0`. Before, it accepted only `0.5.0`.
- `@dovetail-ts/inspector` accepts `@switchyard-ts/core`, `@switchyard-ts/ember` and `@switchyard-ts/graph` at `>=0.5.0 <0.9.0`. Before, it accepted only `0.5.0`.
- `@dovetail-ts/test-support` accepts `@harnessed-ts/core`, `@harnessed-ts/dom` and `@harnessed-ts/should` at `^0.10.0 || ^0.11.0`.

The ranges keep the old versions, so an app on Switchyard 0.5 or Harnessed 0.10 continues to work. The code needs no change. The maintainer can change the ranges to accept only the new versions.

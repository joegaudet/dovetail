---
'@dovetail-ts/notifications': patch
---

A Switchyard statechart now holds the state of `NotificationInbox` (`idle`, `loading` or `error`). The inbox stays `loading` until each page that is in progress loads. Before, the first request to end set `idle`, also when a page was still in progress.

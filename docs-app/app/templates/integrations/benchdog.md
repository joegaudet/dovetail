# Benchdog

`@dovetail-ts/integrations/benchdog` sends the Benchdog flag changes through Dovetail, and sends
Dovetail notifications for approvals and scheduled changes. The types are structural, so the
entry fits `@benchdog-ts/client`, `@benchdog-ts/core` and `@benchdog-ts/admin-api`.

## The room of an environment

`benchdogRoom(environment)` gives the room of the flag changes of one environment:
`benchdog:production`. If the server has an `authorize` hook, the hook must let the users join
this room.

## liveFlags

`liveFlags(client, connection, environment)` joins the room of the environment. For each change
in the room, it calls `client.refresh()`. After a reconnect, it calls `refresh()` again, because
a change can come while the client is offline. The client then needs no `live: true` and no
`/stream` EventSource.

```ts
import { createClient, readPayload } from '@benchdog-ts/client'
import { liveFlags } from '@dovetail-ts/integrations/benchdog'

const benchdog = createClient({ flags, payload: readPayload() })
const stop = liveFlags(benchdog, connection, 'production')
```

- It holds the room with `connection.retain`, and reads it with `onFeed`. The change documents do
  not go into the store, which has no schema for them.
- A failed `refresh()` keeps the last values. The next change or reconnect tries again.
- `stop()` stops it and releases the room.

## dovetailChangeFeed

`dovetailChangeFeed(server)` is a Benchdog `ChangeFeed`, for `createAdminApi({ feed })` and
`createBenchdog({ feed })`. Each `publish(environment)` calls the listeners of the process, and
sends a `benchdog-change` document to the room of the environment. The browser clients get it
with `liveFlags`.

## notifyApprovals and notifySchedules

Two wrappers send notifications with `server.notify(user, payload)` of the
[Node server](../servers/node-server.md). Each wrapper gives the store back with one method
changed. The other methods of the store stay as they are.

| Wrapper                                          | Wraps           | Sends                                                                                                                                                      |
| ------------------------------------------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notifyApprovals(store, { notify, approvers })`  | `ApprovalStore` | `benchdog.approval-requested` to each approver, but not to the person who asked. Then `benchdog.approval-approved` or `-rejected` to the person who asked. |
| `notifySchedules(store, { notify, recipients })` | `FlagStore`     | `benchdog.schedule-applied` to the recipients, for each write with the audit action `schedule.apply` (from `applyDueSchedules` or `startScheduler`).       |

Benchdog has no list of users, so `approvers(environment)` and `recipients(environment, flag)`
come from your app. A failed notification goes to `onError` (default `console.error`). The
approval or the change stays.

```ts
import { MemoryApprovalStore, startScheduler } from '@benchdog-ts/core'
import { createAdminApi } from '@benchdog-ts/admin-api'
import {
  dovetailChangeFeed,
  notifyApprovals,
  notifySchedules,
} from '@dovetail-ts/integrations/benchdog'

const notify = (user, payload) => dovetail.notify(user, payload)
const store = notifySchedules(flagStore, { notify, recipients: () => ['ops-lead'] })
const api = createAdminApi({
  store,
  feed: dovetailChangeFeed(dovetail),
  approvals: notifyApprovals(new MemoryApprovalStore(), {
    notify,
    approvers: environment => approversOf(environment),
  }),
  // …
})
startScheduler({ store, environments: ['production'] })
```

`dovetail` is the server of `createDovetailServer`. The notifications go to the per-user rooms,
and the inbox shows them. Read [Notifications](../features/notifications.md).

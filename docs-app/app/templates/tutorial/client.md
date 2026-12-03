# Step 2: the client

The Ember app has one `dovetail` service. You configure it one time, and it makes the
connection, the optimistic ledger and the offline queue.

## Configure the service

Configure the service in the application route. The `sink` is where the store feed goes:
`storeSink(store)` puts each document in the WarpDrive store with `store.push`.

```ts
// app/routes/application.ts
import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type { Store } from '@warp-drive/core'
import type { DovetailService } from '@dovetail-ts/ember'
import { WebSocketTransport } from '@dovetail-ts/transport-ws'
import { storeSink } from '@dovetail-ts/warp-drive'

const ANA = { id: 'ana', name: 'Ana', color: '#1d4ed8' }

export default class ApplicationRoute extends Route {
  @service declare dovetail: DovetailService
  @service declare store: Store

  async beforeModel() {
    await this.dovetail.configure({
      transport: () => new WebSocketTransport({ url: `ws://${location.host}/dovetail/ws` }),
      getToken: () => 'ana-token',
      user: ANA,
      sink: storeSink(this.store),
    })
  }
}
```

- `transport` makes a new transport for each attempt. A transport opens one time only. After a
  disconnect, the connection makes a new one, with a backoff.
- `getToken` is the auth hook. The connection calls it before each attempt. This tutorial uses a
  fixed token. A real app gives the token of its login.
- `user` is the local user. The avatars, the live cursors and the editor carets show its name
  and its color.
- `sink` turns on the sync client. Without a sink, the service has no writes and no queue.

`configure()` connects at once and starts the sync client. The queue opens the IndexedDB
database `dovetail`. To use another name, give `dbName`.

## Look at the state

The service copies the state of the connection into tracked fields. Templates can read them:

- `connectionState`: `idle`, `connecting`, `open`, `reconnecting`, `offline` or `closed`.
- `status`: `online`, `connecting`, `reconnecting` or `offline`. The components show it.
- `online`, `queued`, `deadLetters` and `errors`.

Open the app. The `status` of the service goes from `connecting` to `online` when the server
answers the `hello` with a `welcome`.

## If the connection does not open

- The server refuses a token that `authenticate` does not know. The connection closes and tries
  again later with a new token from `getToken`.
- A WebSocket URL with the wrong host or path never opens. The state stays at `reconnecting`.
  Check the proxy of the dev server (step 1).

Next: [live records](live-records.md).

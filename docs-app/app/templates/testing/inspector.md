# Inspector

`@dovetail-ts/inspector` is a development panel for Dovetail. It shows the connection state and
its transitions, the rooms with their holders, the write queue, the dead letters, the ledger
errors, the presence peers and the sync state of each document. It uses Joinery components.

## Show the panel

Give the panel the `dovetail` service of `@dovetail-ts/ember`:

```gts
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { DovetailInspector } from '@dovetail-ts/inspector'
import type { DovetailService } from '@dovetail-ts/ember'

export default class DevTools extends Component {
  @service declare dovetail: DovetailService
  presence = [this.dovetail.presence(this, 'board:1')]

  <template><DovetailInspector @dovetail={{this.dovetail}} @presence={{this.presence}} /></template>
}
```

| Argument      | What it does                                                                           |
| ------------- | -------------------------------------------------------------------------------------- |
| `@dovetail`   | The `dovetail` service. The panel reads its `connection` and its `sync` client.        |
| `@connection` | A `Connection`, in place of the one of the service.                                    |
| `@sync`       | A `SyncClient`, in place of the one of the service.                                    |
| `@presence`   | The presence rooms to show: each item has `room` and `presence` (a `LivePresence`).    |
| `@docs`       | The doc sessions to show (`DocSession`, or `liveDoc.session`).                         |
| `@snapshot`   | Plain data (an `InspectorSnapshot`) in place of the live objects, for a story or docs. |

The panel reads its arguments one time, when it renders. It stops following the core objects when
it is destroyed. The connection does not list its presence rooms and its doc sessions, so give
them as arguments.

## What the panel shows

| Part                           | What it shows                                                                                   |
| ------------------------------ | ----------------------------------------------------------------------------------------------- |
| Connection                     | The state, the attempt and the session.                                                         |
| Transitions                    | Each transition of the statechart: `dropped: open → offline`. The last 100, from the render on. |
| Rooms                          | Each room with its last feed cursor and its number of holders: `note:1 @ c3 (2 holders)`.       |
| Queue                          | The number of writes in the queue.                                                              |
| Dead letters and ledger errors | Each refused write: `upsert note 1 (422): The title is empty`.                                  |
| Presence                       | Each peer of each presence room: `board:1: Ben (online)`.                                       |
| Documents                      | Each doc session and its sync state: `note:2 body: synced` or `note:2 body: syncing`.           |

The number of holders is `connection.holders(room)`: the `retain` calls of the room that are not
released. A second hold sends no message, so the panel follows `onHoldersChange`. Read
[Connection and life cycle](../features/connection.md).

## The model

`InspectorModel` is the live data of the panel, without the template. It takes the same sources
(`dovetail`, `connection`, `sync`, `presence`, `docs`, and `limit` and `now` for the history) and
copies their state into tracked fields: `connection`, `history`, `rooms`, `sync`, `presence` and
`docs`. Call `destroy()` to stop it.

## The statechart

The panel does not show the chart of the statechart. To see the live chart, use
`<SwitchyardDebug @machine={{connection.machine}} />` of `@switchyard-ts/ember/debug`. Read
[Switchyard](../integrations/switchyard.md).

## Test with the harness

`InspectorHarness` of `@dovetail-ts/test-support` reads the panel:

| Method          | What it gives                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `state()`       | The connection state (`idle`, `connecting`, `open`, `reconnecting`, `offline`, `closed`), or `none`. |
| `history()`     | Each transition, oldest first.                                                                       |
| `rooms()`       | Each room, with its cursor and its holders.                                                          |
| `holders()`     | The number of holders of each room, in the order of `rooms()`.                                       |
| `queued()`      | The number of writes in the queue.                                                                   |
| `deadLetters()` | Each dead letter.                                                                                    |
| `errors()`      | Each ledger error.                                                                                   |
| `peers()`       | Each peer of each presence room.                                                                     |
| `docs()`        | Each document and its sync state.                                                                    |

The sample below is the code of a guide test (`docs-app/tests/examples`). It uses the helpers of
[Harnesses](harnesses.md#configure-the-tests). `dovetail.subscribe` and `retain` give the room two
holders. The device then goes offline, and a write waits in the queue.

```gts
const page = inPageServer()
const dovetail = await configureDovetail(this.owner, page)
await render(<template><DovetailInspector @dovetail={{dovetail}} /></template>)
const inspector = new InspectorHarness(ember())
await inspector.state.should.equal('open')

// Two holders of one room: the subscription of the test, and one more hold.
dovetail.subscribe(this, 'note:1')
const release = dovetail.connection!.retain('note:1')
await inspector.rooms.should.deep.equal(['note:1 @ c0 (2 holders)'])
await inspector.holders.should.deep.equal([2])
release()
await inspector.holders.should.deep.equal([1])

page.network.set('offline')
await inspector.state.should.equal('offline')
await inspector.history.should.include('dropped: open → offline')
await dovetail.write('note:1', {
  op: 'upsert',
  document: { data: { type: 'note', id: '1', attributes: { title: 'Plan' } } },
})
await inspector.queued.should.equal(1)

page.network.set('online')
await inspector.state.should.equal('open')
await inspector.queued.should.equal(0)
```

The history starts when the panel renders. The connection can open before or after the render,
so the sample checks one entry with `include`. It does not check the full history.

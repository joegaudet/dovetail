# Test support

`@dovetail-ts/test-support` has the parts to test an app that uses Dovetail: a fake transport, a
fake clock, a network switch, a fake IndexedDB, and a harness for each component. Install it as a
dev dependency:

```bash
pnpm add -D @dovetail-ts/test-support @harnessed-ts/core @harnessed-ts/ember @harnessed-ts/should
```

Read [Harnesses](harnesses.md) for the component harnesses, the matchers and the samples.

## The parts

| Part                   | Package                       | Job                                                                  |
| ---------------------- | ----------------------------- | -------------------------------------------------------------------- |
| `inPageServer()`       | `@dovetail-ts/server/browser` | A full server and its transports in the page, with an online switch. |
| `FakeHub`              | `@dovetail-ts/test-support`   | An in-page transport hub, with the slow and flaky modes.             |
| `NetworkSwitch`        | `@dovetail-ts/test-support`   | The network of a test: online, offline, slow or flaky.               |
| `FakeClock`            | `@dovetail-ts/test-support`   | A clock that moves only when the test tells it to.                   |
| `installFakeIndexedDB` | `@dovetail-ts/test-support`   | An in-memory IndexedDB, for queue tests on Node.                     |
| `DovetailHarness`      | `@dovetail-ts/test-support`   | The base of the component harnesses.                                 |
| `RecordedHarness`      | `@dovetail-ts/test-support`   | A `should` check of a value that is not on the page.                 |

## RecordedHarness

Harnessed 0.11 gives `should` only to the methods of a harness. Some checks read a value that is
not on the page: the warnings of a server, the ops in a sink, or the document of a second user.
For these checks, `RecordedHarness.of(env, read)` gives a harness with one method, `value()`. It
calls `read`.

```ts
import { ember } from '@harnessed-ts/ember'
import { RecordedHarness } from '@dovetail-ts/test-support'

const sink = RecordedHarness.of(ember(), () => ops.length)
await sink.value().should.equal(1)
```

- With `retryAssertions` on, the check calls `read` again on each try, until it passes or the
  time ends.
- A failure shows the last value that `read` gave.
- The harness reads no element. For a value that a component shows, use the harness of the
  component.

## inPageServer

`inPageServer(options)` of `@dovetail-ts/server/browser` gives a real server core and the client
transports of the same page. It has no Node code, so it runs in a browser test, in a story and in
a demo. App code can import it, because the lint rule `ember/no-test-support-import` refuses
`@dovetail-ts/test-support` in `app/`.

```ts
import { Connection } from '@dovetail-ts/core'
import { inPageServer } from '@dovetail-ts/server/browser'

const page = inPageServer({ authenticate: token => (token === 't1' ? { id: 'u1' } : null) })
const connection = new Connection({
  transport: page.connect,
  network: page.network,
  getToken: () => 't1',
})
connection.connect()
page.network.set('offline') // the open transports close, and the client sees offline
```

- `inPageServer(options)` takes the options of `createDovetailServer`. It gives `server`,
  `connect()` (a new `ClientTransport`) and `network`.
- Each message goes as text through `parseMessage`, in a new task, as on a real wire.
- With `options.clock`, the messages wait for the clock, so a test with a `FakeClock` moves them
  with `tick`.
- `network` has `isOnline`, `subscribe(listener)` and `set('online' | 'offline')`. Offline, the
  open transports close with the code 1006, and a new one does not open.
- `server` is the `DovetailServer`. Call `server.publish`, `server.notify` and `server.close()`
  on it.

## FakeHub and NetworkSwitch

`FakeHub` is the in-page transport of the Dovetail tests. Use it when a test needs the slow or the
flaky network:

```ts
import { Connection } from '@dovetail-ts/core'
import { createDovetailServer } from '@dovetail-ts/server/browser'
import { FakeHub, NetworkSwitch } from '@dovetail-ts/test-support'

const network = new NetworkSwitch({ latency: 200 })
const hub = new FakeHub({ network })
const server = createDovetailServer()
hub.onConnection(peer => server.accept(peer))

const connection = new Connection({ transport: () => hub.connect(), network })
connection.connect()
network.set('slow') // each message waits 200 ms
```

- `hub.connect()` gives a client transport. When it opens, the hub gives its server end to each
  `onConnection` listener.
- `hub.connections` is the number of open connections.
- `FakeHubOptions`: `clock` (the deliveries wait for it) and `network`.

`NetworkSwitch` has four modes:

| Mode      | What happens                                                             |
| --------- | ------------------------------------------------------------------------ |
| `online`  | Each message arrives in the next task.                                   |
| `offline` | The hub closes each connection, and a new one does not open.             |
| `slow`    | Each message waits `latency` ms (default 500).                           |
| `flaky`   | A message drops its connection with the chance `dropRate` (default 0.2). |

The `seed` option makes the flaky mode give the same drops in each run. With a `target` (for
example `window`), the switch also sends the `online` and `offline` events of the browser.

## FakeClock

`FakeClock` has the timer methods of the browser (`now`, `setTimeout`, `clearTimeout`,
`setInterval`, `clearInterval`). So each part that takes a `clock` option takes it: the
connection (backoff, ack timeout, heartbeat), the sync client (retry backoff), the presence room
(away, typing, pointer), the server (awareness timeout) and the hub.

```ts
import { FakeClock } from '@dovetail-ts/test-support'

const clock = new FakeClock(Date.parse('2026-12-03T10:00:00Z'))
const presence = new PresenceRoom({ connection, room: 'board:1', user, clock, awayAfter: 1000 })
clock.tick(1000) // the status is now `away`
```

- `tick(ms)` moves the clock and runs each timer that comes due, in time order.
- `runAll()` runs each timer, also the timers that they set. It throws on a timer that sets
  itself again without end. An open connection always has a heartbeat timer, so a test that uses
  `runAll()` gives the connection `heartbeatInterval: 0`, or uses `tick`.
- `pending` is the number of timers that did not run yet.

## installFakeIndexedDB

The queue and the doc storage use IndexedDB. A browser test has a real IndexedDB: give each test
its own database name (`dbName` of the service). A Vitest test on Node has no IndexedDB, so
install a fake one:

```ts
import { afterEach, beforeEach } from 'vitest'
import { installFakeIndexedDB } from '@dovetail-ts/test-support'

let restore = () => {}
beforeEach(() => (restore = installFakeIndexedDB()))
afterEach(() => restore())
```

Each call gives a new, empty `indexedDB`, and returns a function that puts back what was there
before.

## Tabs in one page

The sync client uses a Web Lock to choose the leader tab, and a `BroadcastChannel` to talk to the
other tabs. In a test, give the sync options `{ locks: LOCAL_LOCKS, channel: undefined }`. Then
the tests of one page do not share a lock or a channel.

// The setup of the samples of the testing guide (testing/harnesses.md). The page shows the code
// between `#region` and `#endregion`.
// #region setup
import type Owner from '@ember/owner'
import { configure } from '@harnessed-ts/core'
import { LOCAL_LOCKS } from '@dovetail-ts/core'
import type { NetworkSignal } from '@dovetail-ts/core'
import type { DovetailConfig, DovetailService } from '@dovetail-ts/ember'
import type { ClientTransport } from '@dovetail-ts/protocol'

/** The messages arrive after the render, so each `should` check reads again until it passes. */
export function setupRetries(hooks: NestedHooks): void {
  hooks.beforeEach(() => configure({ retryAssertions: true }))
  hooks.afterEach(() => configure({ retryAssertions: false }))
}

/** An in-page server: `inPageServer()`, or a `FakeHub` with its `NetworkSwitch`. */
interface TestServer {
  connect(): ClientTransport
  network: NetworkSignal
}

let databases = 0

/** Configures the `dovetail` service of the test on an in-page server. `config` adds options. */
export async function configureDovetail(
  owner: Owner,
  server: TestServer,
  config: Partial<DovetailConfig> = {},
): Promise<DovetailService> {
  const dovetail = owner.lookup('service:dovetail') as DovetailService
  await dovetail.configure({
    transport: () => server.connect(),
    user: { id: 'u1', name: 'Ana', color: '#1d4ed8' },
    sink: { apply: () => {} },
    // Each test has its own database, so the queue of one test does not go to the next one.
    dbName: `guide-test-${++databases}-${Date.now()}`,
    connection: { network: server.network },
    // One "tab" in the page: no Web Lock and no BroadcastChannel to other tests.
    sync: { locks: LOCAL_LOCKS, channel: undefined },
    ...config,
  })
  return dovetail
}
// #endregion

// The samples of the testing guide (testing/harnesses.md): the status components on an in-page
// server. The page shows the code between `#region` and `#endregion`.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ALWAYS_ONLINE } from '@dovetail-ts/core'
import { ConnectionBadge, SyncStatus } from '@dovetail-ts/ember'
import { createDovetailServer, inPageServer } from '@dovetail-ts/server/browser'
import {
  ConnectionBadgeHarness,
  FakeHub,
  NetworkSwitch,
  SyncStatusHarness,
} from '@dovetail-ts/test-support'
import { configureDovetail, setupRetries } from './setup.ts'

module('Example | status components', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('the badge and the sync status show offline, and the queued write', async function () {
    // #region connection-badge
    const page = inPageServer()
    const dovetail = await configureDovetail(this.owner, page)
    await render(
      <template>
        <ConnectionBadge />
        <SyncStatus />
      </template>,
    )
    const badge = new ConnectionBadgeHarness(ember())
    const status = new SyncStatusHarness(ember())
    await badge.state.should.equal('online')

    page.network.set('offline')
    await dovetail.write('note:1', {
      op: 'upsert',
      document: { data: { type: 'note', id: '1', attributes: { title: 'Plan' } } },
    })
    await badge.text.should.equal('Offline · 1 queued')
    await status.text.should.equal('Offline: 1 change waits')

    page.network.set('online')
    await badge.state.should.equal('online')
    await status.state.should.equal('saved')
    // #endregion
    page.server.close()
  })

  test('the badge shows reconnecting when only the server is down', async function () {
    // #region fake-hub
    const network = new NetworkSwitch()
    const hub = new FakeHub({ network })
    const server = createDovetailServer()
    hub.onConnection(peer => server.accept(peer))
    // The device stays online, and the hub drops each connection: the server is down.
    await configureDovetail(this.owner, { connect: () => hub.connect(), network: ALWAYS_ONLINE })
    await render(<template><ConnectionBadge /></template>)
    const badge = new ConnectionBadgeHarness(ember())
    await badge.state.should.equal('online')

    network.set('offline')
    await badge.state.should.equal('reconnecting')
    await badge.text.should.equal('Reconnecting')
    // #endregion
    server.close()
  })
})

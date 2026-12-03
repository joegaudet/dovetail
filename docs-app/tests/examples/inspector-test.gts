// The sample of the inspector page (testing/inspector.md): the panel on an in-page server. The
// page shows the code between `#region` and `#endregion`.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DovetailInspector } from '@dovetail-ts/inspector'
import { inPageServer } from '@dovetail-ts/server/browser'
import { InspectorHarness } from '@dovetail-ts/test-support'
import { configureDovetail, setupRetries } from './setup.ts'

module('Example | inspector', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('the panel shows the state, the holders, the history and the queue', async function () {
    // #region inspector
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
    // #endregion
    page.server.close()
  })
})

// The samples of the testing guide (testing/harnesses.md): a live notification in the inbox. The
// page shows the code between `#region` and `#endregion`.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Inbox, InboxButton, NotificationInbox } from '@dovetail-ts/notifications'
import { inPageServer } from '@dovetail-ts/server/browser'
import { InboxButtonHarness, InboxHarness } from '@dovetail-ts/test-support'
import { configureDovetail, setupRetries } from './setup.ts'

module('Example | inbox', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('a notification from the server shows in the inbox', async function () {
    // #region inbox
    const page = inPageServer({ authenticate: token => (token === 't1' ? { id: 'u1' } : null) })
    const inbox = new NotificationInbox({
      userId: 'u1',
      getToken: () => 't1',
      // The in-page server has no HTTP routes: the first page is empty.
      fetch: () => Promise.resolve(Response.json({ data: [], meta: { next: null, unread: 0 } })),
      describe: item => `${item.actor.id} ${item.verb} on ${item.target.id}`,
    })
    const dovetail = await configureDovetail(this.owner, page, {
      getToken: () => 't1',
      sink: inbox.sink(),
    })
    const stop = dovetail.sync ? inbox.connect(dovetail.sync) : () => {}
    await render(
      <template>
        <InboxButton @inbox={{inbox}} />
        <Inbox @inbox={{inbox}} />
      </template>,
    )
    const button = new InboxButtonHarness(ember())
    const panel = new InboxHarness(ember())
    await panel.state.should.equal('empty')
    // The server sends a notification only to the members of the per-user room.
    await new Promise<void>(joined => dovetail.connection?.onJoin('user:u1', joined))

    await page.server.notify('u1', {
      verb: 'commented',
      actor: { type: 'user', id: 'ben' },
      target: { type: 'note', id: 'note-1' },
    })
    await button.unread.should.equal('1')
    await panel.notifications.should.deep.equal(['ben commented on note-1'])

    await panel.markRead(0)
    await button.unread.should.equal('0')
    // #endregion
    stop()
    page.server.close()
  })
})

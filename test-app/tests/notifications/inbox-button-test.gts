// <Dovetail::InboxButton>: the unread count, live from an in-page Dovetail server.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { InboxButton } from '@dovetail-ts/notifications'
import { FakeClock, InboxButtonHarness } from '@dovetail-ts/test-support'
import { demo } from 'test-app/stories/notifications/demo'
import { settle } from './settle.ts'

module('Notifications | InboxButton', function (hooks) {
  setupRenderingTest(hooks)
  let stop = () => {}
  hooks.afterEach(() => stop())

  test('shows the unread count of the server, and updates it live', async function () {
    const clock = new FakeClock(Date.parse('2026-12-03T10:00:00Z'))
    const d = demo({
      clock,
      seed: [
        { verb: 'commented', actor: 'u2', target: 'note-1', minutesAgo: 5 },
        { verb: 'mentioned', actor: 'u3', target: 'note-2', minutesAgo: 3, read: true },
      ],
    })
    stop = d.stop
    await d.ready
    await settle(clock)
    const inbox = d.inbox
    await render(<template><InboxButton @inbox={{inbox}} /></template>)
    const button = new InboxButtonHarness(ember())
    await button.unread.should.equal('1')
    await button.label.should.equal('Inbox, 1 unread')
    await button.state.should.equal('unread')

    await d.notify('assigned')
    await settle(clock)
    await button.unread.should.equal('2')

    await d.inbox.markAllRead()
    await settle(clock)
    await button.unread.should.equal('0')
    await button.label.should.equal('Inbox, no unread notifications')
    await button.state.should.equal('empty')
  })
})

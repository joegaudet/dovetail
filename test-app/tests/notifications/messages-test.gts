// The notification components with a translator (the msgid contract).
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Inbox, InboxButton, messages } from '@dovetail-ts/notifications'
import { FakeClock, InboxButtonHarness, InboxHarness } from '@dovetail-ts/test-support'
import { demo } from 'test-app/stories/notifications/demo'
import { settle } from './settle.ts'
import { translatorOf } from '../helpers/translator.ts'

module('Notifications | messages', function (hooks) {
  setupRenderingTest(hooks)
  let stop = () => {}
  hooks.afterEach(() => stop())

  async function start() {
    const clock = new FakeClock(Date.parse('2026-12-03T10:00:00Z'))
    const d = demo({
      clock,
      seed: [{ verb: 'commented', actor: 'u2', target: 'note-1', minutesAgo: 5, read: true }],
    })
    stop = d.stop
    await d.ready
    await settle(clock)
    return d.inbox
  }

  test('the inbox shows the text of the translator', async function () {
    this.owner.register(
      'translator:main',
      translatorOf({
        [messages.inboxUnreadTab.id]: 'Non lues',
        [messages.inboxCaughtUp.id]: 'Vous avez tout lu.',
      }),
      { instantiate: false },
    )
    const inbox = await start()
    await render(<template><Inbox @inbox={{inbox}} /></template>)
    const h = new InboxHarness(ember())
    await h.selectedTab.should.equal('Non lues')
    await h.emptyText.should.equal('Vous avez tout lu.')
  })

  test('the inbox button shows the label of the translator', async function () {
    this.owner.register(
      'translator:main',
      translatorOf({ [messages.inboxButtonEmpty.id]: 'Boîte de réception, rien de nouveau' }),
      { instantiate: false },
    )
    const inbox = await start()
    await render(<template><InboxButton @inbox={{inbox}} /></template>)
    await new InboxButtonHarness(ember()).label.should.equal('Boîte de réception, rien de nouveau')
  })
})

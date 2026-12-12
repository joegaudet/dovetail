// Every built-in string of the notification components goes through the translator: with the
// msgid pseudo-locale, each one is wrapped in ⟦…⟧. Only the app data stays as written.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { pseudo } from 'msgid'
import { ActivityFeed, Inbox, InboxButton } from '@dovetail-ts/notifications'
import type { ActivityEvent } from '@dovetail-ts/notifications'
import { FakeClock, InboxHarness, StringsHarness } from '@dovetail-ts/test-support'
import { demo } from 'test-app/stories/notifications/demo'
import { settle } from './settle.ts'

/** The date and time that the components show: browser data, not a built-in string. */
const time = (iso: string) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  )

module('Notifications | pseudo-locale', function (hooks) {
  setupRenderingTest(hooks)
  let stop = () => {}
  hooks.afterEach(() => stop())
  hooks.beforeEach(function () {
    this.owner.register('translator:main', pseudo(), { instantiate: false })
  })

  test('the inbox and its button wrap each built-in string', async function () {
    const clock = new FakeClock(Date.parse('2026-12-03T10:00:00Z'))
    const d = demo({
      clock,
      inbox: { pageSize: 1 },
      seed: [
        { verb: 'commented', actor: 'u2', target: 'note-1', minutesAgo: 30 },
        { verb: 'mentioned', actor: 'u3', target: 'note-2', minutesAgo: 20, read: true },
      ],
    })
    stop = d.stop
    await d.ready
    await settle(clock)
    const inbox = d.inbox
    await render(
      <template>
        <div data-test-page>
          <InboxButton @inbox={{inbox}} />
          <Inbox @inbox={{inbox}} @tab="all" />
        </div>
      </template>,
    )
    await new InboxHarness(ember()).state.should.equal('ready')
    const data = inbox.items.flatMap(item => [inbox.describe(item), time(item.createdAt)])
    await StringsHarness.at(ember(), testId('page'))
      .untranslated(...data)
      .should.eql([])
  })

  test('the activity feed wraps each built-in string', async function () {
    const events: ActivityEvent[] = []
    await render(<template><ActivityFeed @events={{events}} @hasMore={{true}} /></template>)
    await StringsHarness.at(ember(), testId('dovetail-activity-feed')).untranslated().should.eql([])
  })
})

// <Dovetail::ActivityFeed>: groups of events, live, with older items on scroll.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { tracked } from '@glimmer/tracking'
import { ember } from '@harnessed-ts/ember'
import { ActivityFeed, ActivityLog } from '@dovetail-ts/notifications'
import type { ActivityEvent } from '@dovetail-ts/notifications'
import { ActivityFeedHarness } from '@dovetail-ts/test-support'
import { NAMES } from 'test-app/stories/notifications/demo'

const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 10, minute)).toISOString()
const event = (actor: string, verb: string, minute: number, id = `n${minute}`): ActivityEvent => ({
  verb,
  actor,
  createdAt: at(minute),
  target: { type: 'note', id },
})
const name = (id: string) => NAMES[id] ?? id

/** Waits for the IntersectionObserver of the feed, and for the render. */
async function frame() {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  await settled()
}

module('Notifications | ActivityFeed', function (hooks) {
  setupRenderingTest(hooks)

  test('groups the events of one actor and verb in a short time, and adds live events', async function () {
    const activity = new ActivityLog()
    for (const e of [event('u2', 'edited', 1), event('u2', 'edited', 2), event('u2', 'edited', 3)])
      activity.add(e)
    activity.add(event('u3', 'commented', 4, 'note-1'))
    await render(
      <template><ActivityFeed @events={{activity.events}} @actorName={{name}} /></template>,
    )
    const feed = new ActivityFeedHarness(ember())
    await feed.state.should.equal('ready')
    await feed.groups.should.deep.equal(['Bo commented note note-1', 'Ana edited 3 notes'])
    activity.add(event('u3', 'commented', 5, 'note-2'))
    await settled()
    await feed.groups.should.deep.equal(['Bo commented 2 notes', 'Ana edited 3 notes'])
    await feed.hasMore.should.equal(false)
  })

  test('shows only the events of its scope', async function () {
    const events = [event('u2', 'edited', 1, 'a'), event('u3', 'edited', 2, 'b')]
    const scope = { type: 'note', id: 'b' }
    await render(
      <template><ActivityFeed @events={{events}} @scope={{scope}} @actorName={{name}} /></template>,
    )
    await new ActivityFeedHarness(ember()).groups.should.deep.equal(['Bo edited note b'])
  })

  test('shows an empty state', async function () {
    const events: ActivityEvent[] = []
    await render(<template><ActivityFeed @events={{events}} /></template>)
    const feed = new ActivityFeedHarness(ember())
    await feed.state.should.equal('empty')
    await feed.text.should.equal('No activity yet.')
  })

  test('loads older events when the end of the list becomes visible, and on a press', async function () {
    class Source {
      @tracked events: ActivityEvent[] = [event('u2', 'edited', 50)]
      @tracked hasMore = true
      pages = 0
      loadOlder = async () => {
        this.pages++
        const minute = 40 - this.pages * 10
        this.events = [...this.events, event('u3', 'commented', minute)]
        this.hasMore = this.pages < 2
      }
    }
    const source = new Source()
    await render(
      <template>
        <ActivityFeed
          @events={{source.events}}
          @hasMore={{source.hasMore}}
          @onLoadOlder={{source.loadOlder}}
          @actorName={{name}}
        />
      </template>,
    )
    const feed = new ActivityFeedHarness(ember())
    await frame()
    await feed.groups.should.deep.equal(['Ana edited note n50', 'Bo commented note n30'])
    await feed.hasMore.should.equal(true)
    await feed.loadOlder()
    await feed.groups.should.have.length(3)
    await feed.hasMore.should.equal(false)
  })
})

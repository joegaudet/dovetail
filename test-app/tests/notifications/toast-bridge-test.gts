// <Dovetail::ToastBridge>: notifications and sync events in the Joinery Toaster.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Toaster } from '@ember-joinery/ember'
import { ToastBridge } from '@dovetail-ts/notifications'
import { FakeClock, ToastBridgeHarness } from '@dovetail-ts/test-support'
import { demo } from 'test-app/stories/notifications/demo'
import { settle } from './settle.ts'

module('Notifications | ToastBridge', function (hooks) {
  setupRenderingTest(hooks)
  let stop = () => {}
  hooks.afterEach(() => stop())

  async function start(mute: string[] = []) {
    const clock = new FakeClock(Date.parse('2026-12-03T10:00:00Z'))
    const d = demo({
      clock,
      seed: [{ verb: 'commented', actor: 'u2', target: 'note-1', minutesAgo: 5 }],
    })
    stop = d.stop
    const client = await d.ready
    await settle(clock)
    const inbox = d.inbox
    await render(
      <template>
        <Toaster />
        <ToastBridge @inbox={{inbox}} @client={{client}} @mute={{mute}} />
      </template>,
    )
    return { d, clock, toasts: new ToastBridgeHarness(ember()) }
  }

  test('shows a new notification, and not the ones that were there', async function () {
    const { d, clock, toasts } = await start()
    await toasts.toasts.should.deep.equal([])
    await d.notify('mentioned', 'u3', 'note-2')
    await settle(clock)
    await toasts.toasts.should.deep.equal(['Bo mentioned on note-2'])
  })

  test('does not show a muted type', async function () {
    const { d, clock, toasts } = await start(['mentioned'])
    await d.notify('mentioned')
    await d.notify('assigned')
    await settle(clock)
    await toasts.toasts.should.deep.equal(['Ana assigned on note-1'])
  })

  test('shows offline, then back online in the same toast', async function () {
    const { d, clock, toasts } = await start()
    d.network.set('offline')
    await settle(clock)
    await toasts.toasts.should.deep.equal([
      'You are offline. Your changes will sync when you are back online.',
    ])
    await toasts.types.should.deep.equal(['warning'])
    d.network.set('online')
    await settle(clock, 1000)
    await toasts.toasts.should.deep.equal(['You are back online.'])
    await toasts.types.should.deep.equal(['success'])
  })

  test('shows a rejected write that rolled back', async function () {
    const { d, clock, toasts } = await start()
    d.server.notifications.update = () => Promise.resolve(null)
    await d.inbox.markRead('seed-0')
    await settle(clock)
    await toasts.toasts.should.deep.equal(['A change was rejected and rolled back.'])
    await toasts.types.should.deep.equal(['error'])
  })
})

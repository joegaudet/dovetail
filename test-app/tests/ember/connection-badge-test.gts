import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ALWAYS_ONLINE } from '@dovetail-ts/core'
import { ConnectionBadge } from '@dovetail-ts/ember'
import { ConnectionBadgeHarness } from '@dovetail-ts/test-support'
import { setupRetries, world } from './world.ts'

const note = {
  op: 'upsert' as const,
  document: { data: { type: 'note', id: '1', attributes: { title: 'Plan' } } },
}

module('Ember | <Dovetail::ConnectionBadge>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('shows online when the connection opens', async function () {
    const w = world()
    await w.configure(this.owner)
    await render(<template><ConnectionBadge /></template>)
    const badge = new ConnectionBadgeHarness(ember())
    await badge.state.should.equal('online')
    await badge.text.should.equal('Online')
    await badge.queued.should.equal(0)
    w.destroy()
  })

  test('shows offline and the count of queued writes', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner)
    await render(<template><ConnectionBadge /></template>)
    const badge = new ConnectionBadgeHarness(ember())
    await badge.state.should.equal('online')
    w.network.set('offline')
    await badge.state.should.equal('offline')
    await dovetail.write('note:1', note)
    await badge.text.should.equal('Offline · 1 queued')
    await badge.queued.should.equal(1)
    w.network.set('online')
    await badge.state.should.equal('online')
    await badge.queued.should.equal(0)
    w.destroy()
  })

  test('shows reconnecting when the device is online and the server is not', async function () {
    const w = world({ clientNetwork: ALWAYS_ONLINE })
    await w.configure(this.owner)
    await render(<template><ConnectionBadge /></template>)
    const badge = new ConnectionBadgeHarness(ember())
    await badge.state.should.equal('online')
    w.network.set('offline')
    await badge.state.should.equal('reconnecting')
    await badge.text.should.equal('Reconnecting')
    w.destroy()
  })

  test('takes the state and the count as arguments', async function () {
    await render(<template><ConnectionBadge @state="reconnecting" @queued={{3}} /></template>)
    const badge = new ConnectionBadgeHarness(ember())
    await badge.state.should.equal('reconnecting')
    await badge.text.should.equal('Reconnecting · 3 queued')
  })
})

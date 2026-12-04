import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { SyncStatus } from '@dovetail-ts/ember'
import { SyncStatusHarness } from '@dovetail-ts/test-support'
import { setupRetries, world } from './world.ts'

const note = {
  op: 'upsert' as const,
  document: { data: { type: 'note', id: '1', attributes: { title: 'Plan' } } },
}

module('Ember | <Dovetail::SyncStatus>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('shows saved, then the changes that wait offline, then saved again', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner)
    await render(<template><SyncStatus /></template>)
    const status = new SyncStatusHarness(ember())
    await status.state.should.equal('saved')
    await status.text.should.equal('Saved')
    w.network.set('offline')
    await status.text.should.equal('Offline: all changes saved')
    await dovetail.write('note:1', note)
    await dovetail.write('note:1', note)
    await status.state.should.equal('offline')
    await status.text.should.equal('Offline: 2 changes wait')
    w.network.set('online')
    await status.text.should.equal('Saved')
    w.destroy()
  })

  test('shows the changes that the server has not answered yet', async function () {
    let answer: () => void = () => {}
    const answered = new Promise<void>(resolve => (answer = resolve))
    const w = world({
      server: {
        handleWrite: async () => {
          await answered
          return { ok: true }
        },
      },
    })
    const dovetail = await w.configure(this.owner)
    await render(<template><SyncStatus /></template>)
    const status = new SyncStatusHarness(ember())
    await dovetail.write('note:1', note)
    await status.state.should.equal('syncing')
    await status.text.should.equal('Syncing 1 change')
    answer()
    await status.text.should.equal('Saved')
    w.destroy()
  })

  test('takes the status and the count as arguments', async function () {
    await render(<template><SyncStatus @status="online" @queued={{3}} /></template>)
    await new SyncStatusHarness(ember()).text.should.equal('Syncing 3 changes')
  })
})

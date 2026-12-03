import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DeadLetters } from '@dovetail-ts/ember'
import { DeadLettersHarness } from '@dovetail-ts/test-support'
import { setupRetries, world } from './world.ts'

const note = {
  op: 'upsert' as const,
  document: { data: { type: 'note', id: '1', attributes: { title: '' } } },
}

/** A server that refuses each write until `accept` is true. */
function strictWorld() {
  const rules = { accept: false }
  const w = world({
    server: {
      handleWrite: () =>
        rules.accept
          ? { ok: true }
          : {
              ok: false,
              status: 422,
              errors: [{ title: 'Invalid', detail: 'The title is empty' }],
            },
    },
  })
  return { w, rules }
}

module('Ember | <Dovetail::DeadLetters>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('shows a refused write, and sends it again on retry', async function () {
    const { w, rules } = strictWorld()
    const dovetail = await w.configure(this.owner)
    await render(<template><DeadLetters /></template>)
    const letters = new DeadLettersHarness(ember())
    await letters.state.should.equal('empty')
    await dovetail.write('note:1', note)
    await letters.state.should.equal('failed')
    await letters.titles.should.deep.equal(['Save note 1'])
    await letters.summary.should.equal('1 change failed')
    await letters.summarySize.should.equal('1x1')
    await letters.reasons.should.deep.equal(['The title is empty'])
    rules.accept = true
    await letters.retry(0)
    await letters.state.should.equal('empty')
    w.destroy()
  })

  test('removes a refused write on discard', async function () {
    const { w } = strictWorld()
    const dovetail = await w.configure(this.owner)
    await render(<template><DeadLetters /></template>)
    const letters = new DeadLettersHarness(ember())
    await dovetail.write('note:1', note)
    await letters.titles.should.deep.equal(['Save note 1'])
    await letters.discard(0)
    await letters.state.should.equal('empty')
    await letters.titles.should.deep.equal([])
    w.destroy()
  })
})

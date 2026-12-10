import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { ConnectionBadge, DeadLetters, messages } from '@dovetail-ts/ember'
import { ConnectionBadgeHarness, DeadLettersHarness } from '@dovetail-ts/test-support'
import { setupRetries, world } from './world.ts'
import { translatorOf } from '../helpers/translator.ts'

const note = {
  op: 'upsert' as const,
  document: { data: { type: 'note', id: '1', attributes: { title: '' } } },
}

module('Ember | messages', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('the dead letters show the text of the translator', async function () {
    this.owner.register(
      'translator:main',
      translatorOf({
        [messages.deadLettersSummary.id]: '{count} modification refusée',
        [messages.describeSave.id]: 'Enregistrer {type} {id}',
      }),
      { instantiate: false },
    )
    const w = world({
      server: { handleWrite: () => ({ ok: false, status: 422, errors: [{ title: 'Invalid' }] }) },
    })
    const dovetail = await w.configure(this.owner)
    await render(<template><DeadLetters /></template>)
    const letters = new DeadLettersHarness(ember())
    await dovetail.write('note:1', note)
    await letters.summary.should.equal('1 modification refusée')
    await letters.titles.should.deep.equal(['Enregistrer note 1'])
  })

  test('the connection badge shows the text of the translator', async function () {
    this.owner.register(
      'translator:main',
      translatorOf({
        [messages.connectionOffline.id]: 'Hors ligne',
        [messages.connectionQueued.id]: '{label} · {count} en attente',
      }),
      { instantiate: false },
    )
    await render(<template><ConnectionBadge @state="offline" @queued={{2}} /></template>)
    await new ConnectionBadgeHarness(ember()).text.should.equal('Hors ligne · 2 en attente')
  })
})

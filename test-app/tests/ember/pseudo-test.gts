// Every built-in string of the components goes through the translator: with the msgid
// pseudo-locale, each one is wrapped in ⟦…⟧. Only the app data (names, records) stays as written.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { pseudo } from 'msgid'
import { AvatarStack, ConnectionBadge, DeadLetters, SyncStatus, Typing } from '@dovetail-ts/ember'
import type { PresenceSource } from '@dovetail-ts/ember'
import { DeadLettersHarness, StringsHarness } from '@dovetail-ts/test-support'
import { setupRetries, world } from './world.ts'

const person = (name: string, typing = false) => ({
  user: { id: name, name, color: '#1d4ed8' },
  status: 'online' as const,
  typing,
  pointer: null,
  extra: {},
})

/** The local user Ana, and peers that type. */
const room = (...names: string[]): PresenceSource => ({
  state: {
    self: person('Ana'),
    peers: names.map((name, i) => ({ clientId: `c${i}`, ...person(name, true) })),
  },
})

const NAMES = ['Ana', 'Ben', 'Cy', 'Di', 'A', 'B', 'C', 'D']

module('Ember | pseudo-locale', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)
  hooks.beforeEach(function () {
    this.owner.register('translator:main', pseudo(), { instantiate: false })
  })

  test('the status and presence components wrap each built-in string', async function () {
    const one = room('Ben')
    const two = room('Ben', 'Cy')
    const three = room('Ben', 'Cy', 'Di')
    await render(
      <template>
        <div data-test-page>
          <ConnectionBadge @state="offline" @queued={{2}} />
          <ConnectionBadge @state="online" @queued={{0}} />
          <SyncStatus @status="offline" @queued={{1}} />
          <SyncStatus @status="online" @queued={{3}} />
          <Typing @presence={{one}} />
          <Typing @presence={{two}} />
          <Typing @presence={{three}} />
          <AvatarStack @presence={{three}} @max={{2}} />
        </div>
      </template>,
    )
    await StringsHarness.at(ember(), testId('page'))
      .untranslated(...NAMES)
      .should.eql([])
  })

  test('the dead letters wrap each built-in string', async function () {
    const w = world({ server: { handleWrite: () => ({ ok: false, status: 422, errors: [] }) } })
    const dovetail = await w.configure(this.owner)
    await render(<template><DeadLetters /></template>)
    const strings = StringsHarness.at(ember(), testId('dovetail-dead-letters'))
    await strings.untranslated().should.eql([])
    await dovetail.write('note:1', {
      op: 'upsert',
      document: { data: { type: 'note', id: '1', attributes: { title: '' } } },
    })
    await new DeadLettersHarness(ember()).state.should.equal('failed')
    await strings.untranslated('note').should.eql([])
  })
})

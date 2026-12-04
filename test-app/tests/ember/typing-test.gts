import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Presence, Typing } from '@dovetail-ts/ember'
import { FakeClock, TypingHarness } from '@dovetail-ts/test-support'
import { ana, ben, setupRetries, world } from './world.ts'

const cy = { id: 'u3', name: 'Cy', color: '#047857' }
const di = { id: 'u4', name: 'Di', color: '#7c3aed' }

module('Ember | <Dovetail::Typing>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('names the peers that type, and stops after the typing time', async function () {
    const w = world()
    await w.configure(this.owner, ana)
    await render(
      <template>
        <Presence @room="board:1" as |presence|>
          <Typing @presence={{presence}} />
        </Presence>
      </template>,
    )
    const typing = new TypingHarness(ember())
    await typing.state.should.equal('idle')
    await typing.text.should.equal('')
    // Only the typing time of Ben runs on the fake clock, so the test does not wait for it.
    const clock = new FakeClock()
    const b = w.peer(ben, 'board:1', { typingTimeout: 1500, clock })
    const c = w.peer(cy, 'board:1')
    const d = w.peer(di, 'board:1')
    b.presence.typing()
    await typing.state.should.equal('typing')
    await typing.text.should.equal('Ben is typing')
    c.presence.typing()
    await typing.text.should.equal('Ben and Cy are typing')
    d.presence.typing()
    await typing.text.should.equal('3 people are typing')
    c.presence.stopTyping()
    d.presence.stopTyping()
    await typing.text.should.equal('Ben is typing')
    clock.tick(1500)
    await typing.state.should.equal('idle')
    w.destroy()
  })
})

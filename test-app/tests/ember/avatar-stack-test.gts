import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { AvatarStack, Presence } from '@dovetail-ts/ember'
import type { PresenceSource } from '@dovetail-ts/ember'
import { AvatarStackHarness } from '@dovetail-ts/test-support'
import { ana, ben, setupRetries, world } from './world.ts'

const person = (name: string, status: 'online' | 'away' = 'online') => ({
  user: { id: name, name, color: '#1d4ed8' },
  status,
  typing: false,
  pointer: null,
  extra: {},
})

/** A plain presence source: the local user and `names` as peers. */
const crowd = (...names: string[]): PresenceSource => ({
  state: {
    self: person('Ana'),
    peers: names.map((name, i) => ({ clientId: `c${i}`, ...person(name) })),
  },
})

module('Ember | <Dovetail::AvatarStack>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('shows a second user of the room, and the away status', async function () {
    const w = world()
    await w.configure(this.owner, ana)
    await render(
      <template>
        <Presence @room="board:1" as |presence|>
          <AvatarStack @presence={{presence}} />
        </Presence>
      </template>,
    )
    const stack = new AvatarStackHarness(ember())
    await stack.names.should.deep.equal(['Ana'])
    await stack.labels.should.deep.equal(['Ana (you), online'])
    const bob = w.peer(ben, 'board:1', { awayAfter: 100 })
    await stack.names.should.deep.equal(['Ana', 'Ben'])
    await stack.statuses.should.deep.equal(['online', 'away'])
    await stack.labels.should.deep.equal(['Ana (you), online', 'Ben, away'])
    bob.presence.activity()
    await stack.statuses.should.deep.equal(['online', 'online'])
    w.destroy()
  })

  test('hides the label on the screen without host CSS, and keeps it as the name', async function () {
    const two = crowd('Ben')
    await render(<template><AvatarStack @presence={{two}} /></template>)
    const stack = new AvatarStackHarness(ember())
    await stack.labels.should.deep.equal(['Ana (you), online', 'Ben, online'])
    await stack.labelSizes.should.deep.equal(['1x1', '1x1'])
  })

  test('shows an overflow count after the maximum', async function () {
    const many = crowd('Ben', 'Cy', 'Di', 'Ed', 'Flo')
    await render(<template><AvatarStack @presence={{many}} @max={{3}} /></template>)
    const stack = new AvatarStackHarness(ember())
    await stack.names.should.deep.equal(['Ana', 'Ben', 'Cy'])
    await stack.overflow.should.equal(3)
    await stack.state.should.equal('present')
  })

  test('shows the name in a tooltip on hover', async function () {
    const two = crowd('Ben')
    await render(<template><AvatarStack @presence={{two}} /></template>)
    const stack = new AvatarStackHarness(ember())
    await stack.hoverAvatar(1)
    await stack.tooltip.should.equal('Ben')
  })

  test('shows the name in a tooltip on keyboard focus', async function () {
    const two = crowd('Ben')
    await render(<template><AvatarStack @presence={{two}} /></template>)
    const stack = new AvatarStackHarness(ember())
    await stack.focusAvatar(0)
    await stack.tooltip.should.equal('Ana (you)')
  })

  test('is empty without the local user and with no peers', async function () {
    const alone = crowd()
    await render(<template><AvatarStack @presence={{alone}} @includeSelf={{false}} /></template>)
    const stack = new AvatarStackHarness(ember())
    await stack.state.should.equal('empty')
    await stack.names.should.deep.equal([])
  })
})

import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled, waitUntil } from '@ember/test-helpers'
import { destroy } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { ember } from '@harnessed-ts/ember'
import type { StoreOp } from '@dovetail-ts/protocol'
import { AvatarStack, LivePresence, Presence } from '@dovetail-ts/ember'
import { AvatarStackHarness } from '@dovetail-ts/test-support'
import { ana, ben, setupRetries, world } from './world.ts'

const note = (title: string) => ({ data: { type: 'note', id: '1', attributes: { title } } })

module('Ember | the dovetail service', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('puts the store feed of a room in the sink until the owner is destroyed', async function () {
    const w = world()
    const ops: StoreOp[] = []
    const dovetail = await w.configure(this.owner, ana, {}, { apply: op => ops.push(op) })
    const owner = {}
    dovetail.subscribe(owner, 'note:1')
    await new Promise<void>(resolve => dovetail.connection?.onJoin('note:1', resolve))
    w.server.publish('note:1', note('Plan'))
    // Not a component test: it checks the sink, so it waits for the op, and throws at the timeout.
    await waitUntil(() => ops.length === 1)
    destroy(owner)
    await settled()
    const before = ops.length
    w.server.publish('note:1', note('Later'))
    // Nothing can show that a message does not come, so wait a short time first.
    await new Promise(resolve => setTimeout(resolve, 100))
    if (ops.length !== before) throw new Error('The feed came after the owner was destroyed.')
    w.destroy()
  })

  test('removes the presence of a room when its last owner leaves the page', async function () {
    const w = world()
    await w.configure(this.owner, ana)
    const bob = w.peer(ben, 'board:1')
    const bensView = new LivePresence('board:1', bob.presence)
    class Page {
      @tracked open = true
    }
    const page = new Page()
    await render(
      <template>
        {{#if page.open}}
          <Presence @room="board:1" as |presence|>
            <span>{{presence.room}}</span>
          </Presence>
        {{/if}}
        <AvatarStack @presence={{bensView}} />
      </template>,
    )
    const stack = new AvatarStackHarness(ember())
    await stack.names.should.deep.equal(['Ben', 'Ana'])
    page.open = false
    await stack.names.should.deep.equal(['Ben'])
    w.destroy()
  })
})

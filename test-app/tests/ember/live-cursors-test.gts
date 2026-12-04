import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { LiveCursors, LivePresence, Presence } from '@dovetail-ts/ember'
import type { PresenceSource } from '@dovetail-ts/ember'
import { LiveCursorsHarness } from '@dovetail-ts/test-support'
import { ana, ben, setupRetries, world } from './world.ts'

module('Ember | <Dovetail::LiveCursors>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('shows the pointer of a peer, and sends the local pointer', async function () {
    const w = world()
    await w.configure(this.owner, ana, { pointerThrottle: 0 })
    const bob = w.peer(ben, 'board:1', { pointerThrottle: 0 })
    const bensView = new LivePresence('board:1', bob.presence)
    await render(
      <template>
        <Presence @room="board:1" as |presence|>
          <LiveCursors @presence={{presence}}>
            <div style="block-size: 100px; inline-size: 200px">Ana's board</div>
          </LiveCursors>
        </Presence>
        <LiveCursors @presence={{bensView}}>
          <div style="block-size: 100px; inline-size: 200px">Ben's board</div>
        </LiveCursors>
      </template>,
    )
    const anas = new LiveCursorsHarness(ember()).first()
    const bens = new LiveCursorsHarness(ember()).nth(1)
    await anas.cursorNames.should.deep.equal([])
    bob.presence.setPointer({ x: 0.25, y: 0.5 })
    await anas.cursorNames.should.deep.equal(['Ben'])
    await anas.position('Ben').should.equal('0.25,0.5')
    await anas.pointIn()
    await bens.cursorNames.should.deep.equal(['Ana'])
    bob.presence.setPointer(null)
    await anas.cursorNames.should.deep.equal([])
    w.destroy()
  })

  test('does not put a color of a peer that is not a hex color in a style', async function () {
    const peer = (clientId: string, name: string, color: string) => ({
      clientId,
      user: { id: clientId, name, color },
      status: 'online' as const,
      typing: false,
      pointer: { x: 0.5, y: 0.5 },
      extra: {},
    })
    const hostile: PresenceSource = {
      state: {
        self: { ...peer('me', 'Ana', '#1d4ed8'), pointer: null },
        peers: [
          peer('c1', 'Ben', '#b91c1c'),
          peer('c2', 'Cy', 'url(https://evil.test/x.png)'),
          peer('c3', 'Di', 'var(--secret)'),
        ],
      },
    }
    await render(
      <template>
        <LiveCursors @presence={{hostile}}>
          <div style="block-size: 100px; inline-size: 200px">Board</div>
        </LiveCursors>
      </template>,
    )
    const cursors = new LiveCursorsHarness(ember())
    await cursors.cursorNames.should.deep.equal(['Ben', 'Cy', 'Di'])
    await cursors.colors.should.deep.equal(['#b91c1c', '#6b7280', '#6b7280'])
  })
})

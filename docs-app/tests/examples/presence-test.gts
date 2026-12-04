// The samples of the testing guide (testing/harnesses.md): presence with a second client and a
// fake clock. The page shows the code between `#region` and `#endregion`.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Connection, PresenceRoom } from '@dovetail-ts/core'
import { AvatarStack, Presence, Typing } from '@dovetail-ts/ember'
import { inPageServer } from '@dovetail-ts/server/browser'
import { AvatarStackHarness, FakeClock, TypingHarness } from '@dovetail-ts/test-support'
import { configureDovetail, setupRetries } from './setup.ts'

module('Example | presence', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('the avatar stack and the typing indicator show a second user', async function () {
    // #region presence
    const page = inPageServer()
    await configureDovetail(this.owner, page)
    await render(
      <template>
        <Presence @room='board:1' as |presence|>
          <AvatarStack @presence={{presence}} />
          <Typing @presence={{presence}} />
        </Presence>
      </template>,
    )
    const avatars = new AvatarStackHarness(ember())
    const typing = new TypingHarness(ember())
    await avatars.names.should.deep.equal(['Ana'])

    // Ben is a second client in the same page. His timers run on a fake clock.
    const clock = new FakeClock()
    const connection = new Connection({ transport: page.connect, network: page.network })
    connection.connect()
    const ben = new PresenceRoom({
      connection,
      room: 'board:1',
      user: { id: 'u2', name: 'Ben', color: '#b91c1c' },
      clock,
      typingTimeout: 1500,
    })
    await avatars.names.should.deep.equal(['Ana', 'Ben'])

    ben.typing()
    await typing.text.should.equal('Ben is typing')
    clock.tick(1500)
    await typing.state.should.equal('idle')
    // #endregion
    ben.destroy()
    connection.close()
    page.server.close()
  })
})

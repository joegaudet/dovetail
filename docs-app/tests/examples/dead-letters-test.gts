// The samples of the testing guide (testing/harnesses.md): a write that the server refuses. The
// page shows the code between `#region` and `#endregion`.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'docs-app/tests/helpers'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { DeadLetters } from '@dovetail-ts/ember'
import { inPageServer } from '@dovetail-ts/server/browser'
import { DeadLettersHarness } from '@dovetail-ts/test-support'
import { configureDovetail, setupRetries } from './setup.ts'

module('Example | dead letters', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('a refused write goes to the dead letters, and a discard removes it', async function () {
    // #region dead-letters
    const page = inPageServer({
      handleWrite: () => ({
        ok: false,
        status: 422,
        errors: [{ title: 'Invalid', detail: 'The title is empty' }],
      }),
    })
    const dovetail = await configureDovetail(this.owner, page)
    await render(<template><DeadLetters /></template>)
    const letters = new DeadLettersHarness(ember())
    await letters.state.should.equal('empty')

    await dovetail.write('note:1', {
      op: 'upsert',
      document: { data: { type: 'note', id: '1', attributes: { title: '' } } },
    })
    await letters.state.should.equal('failed')
    await letters.titles.should.deep.equal(['Save note 1'])
    await letters.reasons.should.deep.equal(['The title is empty'])

    await letters.discard(0)
    await letters.state.should.equal('empty')
    // #endregion
    page.server.close()
  })
})

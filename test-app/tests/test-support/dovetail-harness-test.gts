// DovetailHarness, the base of the Dovetail harnesses, in a real browser. The Vitest tests of
// @dovetail-ts/test-support run it on jsdom. This test runs the built package in Chrome.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { DovetailHarness } from '@dovetail-ts/test-support'

module('Test support | DovetailHarness', function (hooks) {
  setupRenderingTest(hooks)

  test('reads the state and the text of a host', async function () {
    await render(
      <template>
        <output data-test-sync-status data-state="synced">All changes saved</output>
      </template>,
    )
    const status = DovetailHarness.at(ember(), testId('sync-status'))
    await status.state.should.equal('synced')
    await status.text.should.equal('All changes saved')
  })
})

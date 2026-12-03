import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { Editor } from '@dovetail-ts/ember/editor'
import { EditorHarness } from '@dovetail-ts/test-support'
import { ana, ben, setupRetries, world } from './world.ts'
import { LiveRoom, ana as storyAna, ben as storyBen } from 'test-app/stories/ember/fixtures'

module('Ember | <Dovetail::Editor>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('co-edits a document with a second user, and shows the caret of each', async function () {
    const w = world()
    await w.configure(this.owner, ana)
    const bensDoc = w.peerDoc('note:1')
    await render(
      <template>
        <Editor @room="note:1" @label="Ana's note" />
        <Editor @doc={{bensDoc}} @user={{ben}} @label="Ben's note" />
      </template>,
    )
    const anas = new EditorHarness(ember()).first()
    const bens = new EditorHarness(ember()).nth(1)
    await anas.type('Hello from Ana')
    await bens.content.should.contain('Hello from Ana')
    await bens.carets.should.deep.equal(['Ana'])
    await anas.state.should.equal('synced')
    await bens.type('Hello from Ben')
    await anas.content.should.contain('Hello from Ben')
    await anas.carets.should.deep.equal(['Ben'])
    w.destroy()
  })
})

module('Ember | the editor story room', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('syncs two editors over the in-page transport of the stories', async function () {
    const live = new LiveRoom()
    const first = live.doc('note:1')
    const second = live.doc('note:1')
    await render(
      <template>
        <Editor @doc={{first}} @user={{storyAna}} @label="First" />
        <Editor @doc={{second}} @user={{storyBen}} @label="Second" />
      </template>,
    )
    await new EditorHarness(ember()).first().type('Hello from Ana')
    const other = new EditorHarness(ember()).nth(1)
    await other.content.should.contain('Hello from Ana')
    await other.carets.should.deep.equal(['Ana Lima'])
    live.destroy()
  })
})

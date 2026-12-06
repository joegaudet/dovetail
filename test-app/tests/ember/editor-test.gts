import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { modifier } from 'ember-modifier'
import type { Editor as TiptapEditor } from '@tiptap/core'
import { ember } from '@harnessed-ts/ember'
import { Editor } from '@dovetail-ts/ember/editor'
import { EditorHarness } from '@dovetail-ts/test-support'
import { ana, ben, setupRetries, world } from './world.ts'
import { LiveRoom, ana as storyAna, ben as storyBen } from 'test-app/stories/ember/fixtures'
import { WikiLinks } from 'test-app/stories/ember/wiki-links'
import { template as extensionStory } from 'test-app/stories/ember/editor-extensions.story'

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

  test('adds the extensions of @extensions after StarterKit and Dovetail', async function () {
    const w = world()
    await w.configure(this.owner, ana)
    const bensDoc = w.peerDoc('note:1')
    const extensions = [WikiLinks]
    await render(
      <template>
        <Editor @room="note:1" @label="Ana's note" @extensions={{extensions}} />
        <Editor @doc={{bensDoc}} @user={{ben}} @label="Ben's note" />
      </template>,
    )
    const anas = new EditorHarness(ember()).first()
    const bens = new EditorHarness(ember()).nth(1)
    await anas.type('Read [[Home]] and [[Ideas]]')
    await anas.marked('wiki-link').should.deep.equal(['[[Home]]', '[[Ideas]]'])
    // The co-edit and the carets of Dovetail still work. Only the editor of Ana marks the links.
    await bens.content.should.contain('Read [[Home]] and [[Ideas]]')
    await bens.carets.should.deep.equal(['Ana'])
    await bens.marked('wiki-link').should.deep.equal([])
    w.destroy()
  })

  test('yields the Tiptap editor, so the code of the app can use it', async function () {
    const w = world()
    await w.configure(this.owner, ana)
    // The code of an app: it writes a text when the editor starts.
    const write = modifier((_element: Element, [editor]: [TiptapEditor | undefined]) => {
      editor?.commands.insertContent('Written by the app')
    })
    await render(
      <template>
        <Editor @room="note:1" as |e|>
          <span {{write e.editor}}></span>
        </Editor>
      </template>,
    )
    const editor = new EditorHarness(ember())
    await editor.content.should.equal('Written by the app')
    await editor.state.should.equal('synced')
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

  test('the story of an extra extension marks the links of its note', async function () {
    await render(extensionStory)
    const editor = new EditorHarness(ember())
    await editor.content.should.equal('Read [[Home]] first, then [[Ideas]].')
    await editor.marked('wiki-link').should.deep.equal(['[[Home]]', '[[Ideas]]'])
  })
})

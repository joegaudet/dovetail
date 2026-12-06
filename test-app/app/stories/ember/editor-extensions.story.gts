// An editor with an extra Tiptap extension of the app (`@extensions`): it marks each [[Page]]
// link. The button uses the Tiptap editor that the editor yields.
import Component from '@glimmer/component'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { modifier } from 'ember-modifier'
import type { Editor as TiptapEditor } from '@tiptap/core'
import { Button } from '@ember-joinery/ember'
import { Editor } from '@dovetail-ts/ember/editor'
import { LiveRoom, ana } from './fixtures.ts'
import Surface from './surface.gts'
import { WikiLinks } from './wiki-links.ts'

class WikiNote extends Component {
  live = new LiveRoom()
  doc = this.live.doc('note:1')
  extensions = [WikiLinks]

  willDestroy(): void {
    super.willDestroy()
    this.live.destroy()
  }

  /** The first text of the note, when the editor starts. */
  start = modifier((_element: HTMLElement, [editor]: [TiptapEditor | undefined]) => {
    if (editor?.isEmpty) editor.commands.setContent('<p>Read [[Home]] first, then [[Ideas]].</p>')
  })

  addLink = (editor: TiptapEditor | undefined) => {
    editor?.chain().focus().insertContent(' [[Inbox]]').run()
  }

  <template>
    <Editor @doc={{this.doc}} @user={{ana}} @label="Note" @extensions={{this.extensions}} as |e|>
      <div
        style="padding: 0.5rem 0.75rem; border-block-start: 1px solid var(--border)"
        {{this.start e.editor}}
      >
        <Button @variant="secondary" @size="sm" {{on "click" (fn this.addLink e.editor)}}>
          Add an [[Inbox]] link
        </Button>
      </div>
    </Editor>
  </template>
}

export const story = { name: 'Dovetail/Editor/Extra extension' }

export const template = <template>
  <Surface @title="An editor with an extension of the app: it marks each [[Page]] link">
    <WikiNote />
  </Surface>
</template>

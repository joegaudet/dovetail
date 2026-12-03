// Two editors of one document, side by side, each on its own connection to an in-page server.
// Type in one: the text and the caret show in the other.
import Component from '@glimmer/component'
import { Editor } from '@dovetail-ts/ember/editor'
import { LiveRoom, ana, ben } from './fixtures.ts'
import Surface from './surface.gts'

class SideBySide extends Component {
  live = new LiveRoom()
  anasDoc = this.live.doc('note:1')
  bensDoc = this.live.doc('note:1')

  willDestroy(): void {
    super.willDestroy()
    this.live.destroy()
  }

  <template>
    <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem">
      <Editor @doc={{this.anasDoc}} @user={{ana}} @label="Ana's editor" />
      <Editor @doc={{this.bensDoc}} @user={{ben}} @label="Ben's editor" />
    </div>
  </template>
}

export const story = { name: 'Dovetail/Editor/Two editors side by side' }

export const template = <template>
  <Surface @title="Two editors of one document, side by side">
    <SideBySide />
  </Surface>
</template>

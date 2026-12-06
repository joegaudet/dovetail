import { Harness, testId } from '@harnessed-ts/core'
import { DovetailHarness } from '../../dovetail-harness'

/**
 * `<Dovetail::Editor>`: a Tiptap editor that co-edits a document. `state()` is `loading` until
 * the doc session starts, then `syncing`, and `synced` when the server has each local change.
 */
@Harness({ host: testId('dovetail-editor') })
export class EditorHarness extends DovetailHarness {
  /** Replaces the content of the editor with `text`, as a user who types it. */
  async type(text: string): Promise<void> {
    await this.#content().fill(text)
  }

  /** The text of the editor. The name labels of the remote carets are in it too. */
  async content(): Promise<string> {
    return (await this.#content().text()).trim()
  }

  /**
   * The text of each element of the content with the `data-test-<id>` attribute. An extension
   * of `@extensions` can give this attribute to its marks and decorations.
   */
  async marked(id: string): Promise<string[]> {
    return this.elementBy(testId(id)).texts()
  }

  /** The names of the peers whose caret the editor shows. */
  async carets(): Promise<string[]> {
    const names = (await this.self.attribute('data-carets')) ?? ''
    return names === '' ? [] : names.split(', ')
  }

  #content() {
    return this.elementBy(testId('dovetail-editor-content'))
  }
}

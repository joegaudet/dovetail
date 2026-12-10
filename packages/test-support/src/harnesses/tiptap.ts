import { testId } from '@harnessed-ts/core'
import { DovetailHarness } from '../dovetail-harness'

/**
 * A Tiptap editor with the extension of `@dovetail-ts/tiptap`. The extension has no host of its
 * own, so the test gives one: `TiptapEditorHarness.at(env, testId('editor-bob'))`.
 */
export class TiptapEditorHarness extends DovetailHarness {
  /** The names on the remote carets. */
  async carets(): Promise<string[]> {
    return this.elementBy(testId('dovetail-caret-label')).texts()
  }

  /** The `style` attributes of the remote carets and of their labels, in one string. */
  async caretStyle(): Promise<string> {
    const styles: string[] = []
    for (const id of ['dovetail-caret', 'dovetail-caret-label']) {
      await this.elementBy(testId(id)).each(async query => {
        styles.push((await query.attribute('style')) ?? '')
      })
    }
    return styles.join(' ')
  }

  /** The text of each remote selection. */
  async selections(): Promise<string[]> {
    return this.elementBy(testId('dovetail-selection')).texts()
  }

  /** The text of each comment that the editor marks. */
  async comments(): Promise<string[]> {
    return this.elementBy(testId('dovetail-comment')).texts()
  }
}

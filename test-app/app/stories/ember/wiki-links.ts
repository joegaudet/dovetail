// A Tiptap extension of an app, for the stories and the tests of `<Editor @extensions>`: it marks
// each `[[Page]]` link of a knowledge base. It uses only `@tiptap/core` and `@tiptap/pm`.
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const LINK = /\[\[[^[\]]+\]\]/g

/** A decoration on each `[[Page]]` of the text. */
function links(state: EditorState): DecorationSet {
  const found: Decoration[] = []
  state.doc.descendants((node, pos) => {
    if (!node.isText) return
    for (const match of (node.text ?? '').matchAll(LINK)) {
      const from = pos + match.index
      found.push(
        Decoration.inline(from, from + match[0].length, {
          class: 'wiki-link',
          'data-test-wiki-link': '',
          style: 'font-weight: 600; text-decoration: underline',
        }),
      )
    }
  })
  return DecorationSet.create(state.doc, found)
}

/** Marks each `[[Page]]` link. It adds a decoration, so it does not change the document. */
export const WikiLinks = Extension.create({
  name: 'wikiLinks',

  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey('wikiLinks'), props: { decorations: links } })]
  },
})

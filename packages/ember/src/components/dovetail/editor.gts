import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { service } from '@ember/service'
import { hash } from '@ember/helper'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import { modifier } from 'ember-modifier'
import { Editor as TiptapEditor } from '@tiptap/core'
import type { AnyExtension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { PresenceRoom } from '@dovetail-ts/core'
import type { PresenceUser } from '@dovetail-ts/core'
import type { DocEngine } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { createDovetail } from '@dovetail-ts/tiptap'
import type { Dovetail, EditorBinding } from '@dovetail-ts/tiptap'
import { yjsBinding } from '@dovetail-ts/tiptap/yjs'
import type DovetailService from '../../services/dovetail.ts'
import { LivePresence } from '../../live.ts'
import '../../styles/editor.css'
import type { LiveDoc } from '../../live.ts'
import { translate } from '../../i18n.ts'
import { messages } from '../../messages.ts'

export interface EditorSignature {
  Args: {
    /** The room of the document. The editor gets the document from the `dovetail` service. */
    room?: string
    /** The engine of the document of `@room`. The default is the Yjs engine. */
    engine?: DocEngine
    /** A document of your own, in place of `@room`: for a second connection, or a story. */
    doc?: LiveDoc
    /** The local user of the carets. The default is the user of the `dovetail` service. */
    user?: PresenceUser
    /** The binding of the engine. The default is `yjsBinding`. */
    binding?: EditorBinding
    /** The accessible name of the text box. The default is `Document`. */
    label?: string
    /**
     * More Tiptap extensions of the app. The editor adds them after StarterKit and the Dovetail
     * extension. They cannot replace these two: do not give an extension with the name of an
     * extension of StarterKit or of Dovetail. A new array makes a new Tiptap editor.
     */
    extensions?: AnyExtension[]
  }
  Blocks: {
    /**
     * The presence of the room, the features of the editor (threads, versions, undo), and the
     * Tiptap editor. `editor` is undefined until the editor starts with the doc session.
     */
    default: [{ presence: LivePresence; features: Dovetail; editor: TiptapEditor | undefined }]
  }
  Element: HTMLDivElement
}

/**
 * A Tiptap editor that co-edits one document of a room through a `DocSession`, and shows the
 * carets of the peers. It yields the presence of the room (for an avatar stack), the Dovetail
 * features of the editor (`features.threads` and `features.versions`) and the Tiptap `editor`.
 */
export default class Editor extends Component<EditorSignature> {
  @service('dovetail') declare dovetail: DovetailService
  readonly features: Dovetail
  readonly doc: LiveDoc
  readonly presence: LivePresence
  readonly user: PresenceUser
  /** The Tiptap editor. It is undefined until the editor starts with the doc session. */
  @tracked editor: TiptapEditor | undefined

  constructor(owner: Owner, args: EditorSignature['Args']) {
    super(owner, args)
    if (args.doc) {
      if (!args.user) throw new Error('Dovetail: <Editor @doc> needs a @user.')
      this.doc = args.doc
      this.user = args.user
      const presence = new LivePresence(
        args.doc.room,
        new PresenceRoom({ user: args.user, awareness: args.doc.handle.awareness }),
      )
      registerDestructor(this, () => presence.destroy())
      this.presence = presence
    } else {
      if (!args.room) throw new Error('Dovetail: give <Editor> a @room or a @doc.')
      // The doc first: then the presence of the room uses the awareness of the document.
      this.doc = this.dovetail.doc(this, args.room, args.engine ?? yjsEngine())
      this.presence = this.dovetail.presence(this, args.room)
      this.user = args.user ?? this.dovetail.user
    }
    const { id, name, color } = this.user
    this.features = createDovetail({
      handle: this.doc.handle,
      binding: args.binding ?? yjsBinding,
      user: { id, name, color },
    })
  }

  /** `loading` until the session starts, then `syncing` or `synced`. */
  get state(): string {
    if (!this.doc.started) return 'loading'
    return this.doc.synced ? 'synced' : 'syncing'
  }

  /** The names of the peers with a caret in the document (the `cursor` field of Tiptap). */
  get carets(): string {
    return this.presence.state.peers
      .filter(peer => peer.extra['cursor'] != null)
      .map(peer => peer.user.name)
      .join(', ')
  }

  mount = modifier((element: HTMLElement) => {
    const editor = new TiptapEditor({
      element,
      extensions: [
        // The CRDT has its own undo, so the undo of StarterKit is off.
        StarterKit.configure({ undoRedo: false }),
        this.features.extension,
        // The extensions of the app come last, so they add to the two above.
        ...(this.args.extensions ?? []),
      ],
      editorProps: {
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': this.args.label ?? translate(this, messages.editorLabel),
          'data-test-dovetail-editor-content': '',
          style: 'min-block-size: 6rem; padding: 0.5rem 0.75rem; outline-offset: 2px',
        },
      },
    })
    this.editor = editor
    return () => editor.destroy()
  })

  <template>
    <div
      data-test-dovetail-editor
      data-state={{this.state}}
      data-carets={{this.carets}}
      style='border: 1px solid var(--border); border-radius: var(--radius); background: var(--background); color: var(--foreground)'
      ...attributes
    >
      {{! The editor starts with the session. An edit before it is not lost (DocSession keeps it),
        but an editor that mounts before the session makes the caret of the peers flaky (ADR 0020). }}
      {{#if this.doc.started}}
        <div {{this.mount}}></div>
      {{/if}}
      {{yield (hash presence=this.presence features=this.features editor=this.editor)}}
    </div>
  </template>
}

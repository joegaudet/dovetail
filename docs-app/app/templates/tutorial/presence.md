# Step 6: presence

Presence shows who is on a note: an avatar for each person, who types, and where each pointer
is. With the connection badge and the sync status of [step 4](offline-writes.md), the user
always sees the state of the sync.

## One awareness for each room

A room has one awareness: the presence and the editor carets share it. For a room with a
document, get the document first, and then the presence. Then the presence uses the awareness of
the document. The service shares one document and one presence for each room, so the editor of
step 5 gets the same objects.

```gts
// app/components/note-page.gts
import Component from '@glimmer/component'
import { service } from '@ember/service'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { AvatarStack, LiveCursors, Typing } from '@dovetail-ts/ember'
import type { DovetailService, LivePresence } from '@dovetail-ts/ember'
import NoteBody from './note-body.gts'

interface NotePageSignature {
  Args: { noteId: string }
}

export default class NotePage extends Component<NotePageSignature> {
  @service declare dovetail: DovetailService

  readonly presence: LivePresence

  constructor(owner: Owner, args: NotePageSignature['Args']) {
    super(owner, args)
    const room = `note:${args.noteId}`
    // The document first: then the presence of the room uses the awareness of the document.
    this.dovetail.doc(this, room, yjsEngine())
    this.presence = this.dovetail.presence(this, room)
  }

  typed = () => this.presence.typing()

  <template>
    <AvatarStack @presence={{this.presence}} @max={{4}} />
    <LiveCursors @presence={{this.presence}}>
      <div {{on 'input' this.typed}}>
        <NoteBody @noteId={{@noteId}} />
      </div>
    </LiveCursors>
    <Typing @presence={{this.presence}} />
  </template>
}
```

## What each component shows

| Component     | What it shows                                                                     |
| ------------- | --------------------------------------------------------------------------------- |
| `AvatarStack` | An avatar for each person, with an `online` or `away` dot, and an overflow count. |
| `LiveCursors` | The pointers of the other people over its block, with their names.                |
| `Typing`      | `Ben is typing`, `Ben and Cy are typing` or `3 people are typing`.                |

- The core adds no DOM listeners. `LiveCursors` sends the pointer of the local user, as a
  fraction (0 to 1) of the size of its box. So people with windows of other sizes see the pointer
  at the same place.
- For typing, call `presence.typing()` in an input handler, as `typed` does above. Typing stops
  3 seconds after the last call.
- A person is `away` after 60 seconds with no `activity()`, `setPointer()` or `typing()`.
- Each avatar is a button. Its name shows in a tooltip on hover and on keyboard focus.
- The typing indicator and the status components are live regions, so a screen reader reads each
  change.

## A room with no document

For a room with no document, for example a board, use the template form:

```hbs
<Dovetail::Presence @room='board:1' as |presence|>
  <Dovetail::AvatarStack @presence={{presence}} />
  <Dovetail::LiveCursors @presence={{presence}}>
    <MyBoard />
  </Dovetail::LiveCursors>
</Dovetail::Presence>
```

Next: [notifications](notifications.md). For the details, read
[Presence](../features/presence.md).

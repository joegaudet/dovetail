# Step 3: live records

The server sends each change of a room as a `feed` message: an upsert of a JSON:API document, or
a delete of one record. The sync client puts each op in the store. So a note that Ben changes
shows in the browser of Ana at once.

## Subscribe to the notes room

`dovetail.subscribe(owner, room)` puts the store feed of a room in the store until the owner is
destroyed. A component is a good owner: the subscription stops when the component goes away.

The feed sends the changes, not the first state. So the component also loads the notes from the
API of the app. It subscribes first, and then loads, so it does not lose a change between the two.

```gts
// app/components/note-list.gts
import Component from '@glimmer/component'
import { service } from '@ember/service'
import type Owner from '@ember/owner'
import type { Store } from '@warp-drive/core'
import type { Type } from '@warp-drive/core/types/symbols'
import type { DovetailService } from '@dovetail-ts/ember'

interface Note {
  [Type]: 'note'
  title: string
}

export default class NoteList extends Component {
  @service declare dovetail: DovetailService
  @service declare store: Store

  get notes() {
    return this.store.peekAll<Note>('note')
  }

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.dovetail.subscribe(this, 'notes')
    void this.load()
  }

  async load() {
    const response = await fetch('/api/notes')
    const document = await response.json()
    // Through the ledger, so the page does not overwrite a change that waits in the queue.
    this.dovetail.sync?.ledger.receive({ op: 'upsert', document })
  }

  <template>
    <ul>
      {{#each this.notes as |note|}}
        <li>{{note.title}}</li>
      {{/each}}
    </ul>
  </template>
}
```

The store needs a schema for the `note` type, as each WarpDrive type does.

## What happens on the wire

1. The component holds the room `notes`. The connection sends `join`, and the server answers
   `ack` with the cursor of the room.
2. Ben saves a note. The server acks his write, and sends a `feed` to the other members of the
   room: Ana gets the upsert.
3. The ledger gives the op to the sink. `storeSink` calls `store.push`, and the list shows the
   change.
4. The connection drops and opens again. It joins `notes` again with the last cursor (`since`),
   and the server sends the changes after that cursor.

Two parts of the app can hold the same room. The connection leaves the room when the last holder
lets it go.

## Change the documents before the push

`storeSink(store, { codec })` calls `codec` on each document before the push. Use it to change
the attributes of a record type, for example with a Millwork codec.

Next: [offline writes](offline-writes.md). For the details, read
[The store feed](../features/store-feed.md).

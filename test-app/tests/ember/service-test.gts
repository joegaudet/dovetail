import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { destroy } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import { ember } from '@harnessed-ts/ember'
import type { StoreOp } from '@dovetail-ts/protocol'
import { AvatarStack, LivePresence, Presence } from '@dovetail-ts/ember'
import { AvatarStackHarness, RecordedHarness } from '@dovetail-ts/test-support'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { IndexedDBDocCache, openDocCacheDB } from '@dovetail-ts/core'
import { ana, ben, setupRetries, world } from './world.ts'

const note = (title: string) => ({ data: { type: 'note', id: '1', attributes: { title } } })

module('Ember | the dovetail service', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('puts the store feed of a room in the sink until the owner is destroyed', async function () {
    const w = world()
    const ops: StoreOp[] = []
    const dovetail = await w.configure(this.owner, ana, {}, { apply: op => ops.push(op) })
    const owner = {}
    dovetail.subscribe(owner, 'note:1')
    await new Promise<void>(resolve => dovetail.connection?.onJoin('note:1', resolve))
    w.server.publish('note:1', note('Plan'))
    // The sink is not on the page, so a RecordedHarness reads its ops. It reads again until the op
    // comes.
    const sink = RecordedHarness.of(ember(), () => ops.length)
    await sink.value().should.equal(1)
    destroy(owner)
    await settled()
    w.server.publish('note:1', note('Later'))
    // Nothing can show that a message does not come, so wait a short time first.
    await new Promise(resolve => setTimeout(resolve, 100))
    await sink.value().should.equal(1)
    w.destroy()
  })

  test('removes the presence of a room when its last owner leaves the page', async function () {
    const w = world()
    await w.configure(this.owner, ana)
    const bob = w.peer(ben, 'board:1')
    const bensView = new LivePresence('board:1', bob.presence)
    class Page {
      @tracked open = true
    }
    const page = new Page()
    await render(
      <template>
        {{#if page.open}}
          <Presence @room="board:1" as |presence|>
            <span>{{presence.room}}</span>
          </Presence>
        {{/if}}
        <AvatarStack @presence={{bensView}} />
      </template>,
    )
    const stack = new AvatarStackHarness(ember())
    await stack.names.should.deep.equal(['Ben', 'Ana'])
    page.open = false
    await stack.names.should.deep.equal(['Ben'])
    w.destroy()
  })

  test('sends a doc edit that comes before the session starts', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner, ana)
    const doc = dovetail.doc({}, 'note:1', yjsEngine())
    doc.handle.map('fields').set('title', 'Early')
    const bens = w.peerDoc('note:1')
    // The document of the peer is not on the page, so a RecordedHarness reads it. It reads again
    // until the edit comes.
    await RecordedHarness.of(ember(), () => bens.handle.map('fields').get('title'))
      .value()
      .should.equal('Early')
    w.destroy()
  })

  test('shows the cached snapshot of a document before the sync, with docCache', async function () {
    const w = world()
    const earlier = yjsEngine().create()
    earlier.map('fields').set('title', 'Cached')
    const db = await openDocCacheDB(`${w.dbName}-cache`)
    await new IndexedDBDocCache(db).save('note:1', 'body', earlier.snapshot())
    db.close()
    w.network.set('offline')
    const dovetail = await w.configure(this.owner, ana, {}, undefined, { docCache: true })
    const doc = dovetail.doc({}, 'note:1', yjsEngine())
    await doc.ready
    await RecordedHarness.of(ember(), () => doc.handle.map('fields').get('title'))
      .value()
      .should.equal('Cached')
    await RecordedHarness.of(ember(), () => doc.synced)
      .value()
      .should.equal(false)
    w.destroy()
  })

  test('closes its IndexedDB databases when it is destroyed', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner, ana, {}, undefined, { docCache: true })
    const doc = dovetail.doc({}, 'note:1', yjsEngine())
    await doc.ready
    destroy(dovetail)
    await settled()
    // An open connection blocks the delete of its database.
    const remove = (name: string) =>
      new Promise<string>(resolve => {
        const request = indexedDB.deleteDatabase(name)
        request.onblocked = () => resolve('blocked')
        request.onsuccess = () => resolve('deleted')
      })
    const results = [await remove(w.dbName), await remove(`${w.dbName}-cache`)]
    await RecordedHarness.of(ember(), () => results.join(' '))
      .value()
      .should.equal('deleted deleted')
    w.destroy()
  })
})

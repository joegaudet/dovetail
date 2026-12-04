import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, waitUntil } from '@ember/test-helpers'
import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import type { Connection } from '@dovetail-ts/core'
import { ember } from '@harnessed-ts/ember'
import { DocSession } from '@dovetail-ts/core'
import { MemoryDocStorage } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { DovetailInspector } from '@dovetail-ts/inspector'
import { InspectorHarness } from '@dovetail-ts/test-support'
import { ana, ben, setupRetries, world } from '../ember/world.ts'

const note = {
  op: 'upsert' as const,
  document: { data: { type: 'note', id: '1', attributes: { title: '' } } },
}

module('Inspector | <DovetailInspector>', function (hooks) {
  setupRenderingTest(hooks)
  setupRetries(hooks)

  test('shows the connection state, its history, the rooms and the queue', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner)
    // The history starts at the render, so the test renders after the open.
    await waitUntil(() => dovetail.connection?.isOpen)
    await render(<template><DovetailInspector @dovetail={{dovetail}} /></template>)
    const inspector = new InspectorHarness(ember())
    await inspector.state.should.equal('open')
    await inspector.history.should.deep.equal([])
    dovetail.subscribe(this, 'note:1')
    await inspector.rooms.should.deep.equal(['note:1 @ c0 (1 holder)'])
    await inspector.holders.should.deep.equal([1])
    const release = dovetail.connection!.retain('note:1')
    await inspector.rooms.should.deep.equal(['note:1 @ c0 (2 holders)'])
    await inspector.holders.should.deep.equal([2])
    release()
    await inspector.holders.should.deep.equal([1])

    w.network.set('offline')
    await inspector.state.should.equal('offline')
    await inspector.history.should.deep.equal(['dropped: open → offline'])
    await dovetail.write('note:1', note)
    await inspector.queued.should.equal(1)

    w.network.set('online')
    await inspector.state.should.equal('open')
    await inspector.queued.should.equal(0)
    await inspector.history.should.deep.equal([
      'dropped: open → offline',
      'online: offline → connecting',
      'opened: connecting → open',
    ])
    w.destroy()
  })

  test('shows a hold that a component takes in its render, after the panel', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner)
    await waitUntil(() => dovetail.connection?.isOpen)
    const connection = dovetail.connection!
    // A component that holds a room from its constructor, in the same render as the panel.
    class Holder extends Component<{ Args: { connection: Connection } }> {
      constructor(owner: Owner, args: { connection: Connection }) {
        super(owner, args)
        args.connection.retain('note:9')
      }
    }
    await render(
      <template>
        <DovetailInspector @dovetail={{dovetail}} />
        <Holder @connection={{connection}} />
      </template>,
    )
    const inspector = new InspectorHarness(ember())
    await inspector.holders.should.deep.equal([1])
    w.destroy()
  })

  test('shows the dead letters and the ledger errors', async function () {
    const w = world({
      server: {
        handleWrite: () => ({
          ok: false,
          status: 422,
          errors: [{ title: 'Invalid', detail: 'The title is empty' }],
        }),
      },
    })
    const dovetail = await w.configure(this.owner)
    await render(<template><DovetailInspector @dovetail={{dovetail}} /></template>)
    const inspector = new InspectorHarness(ember())
    await inspector.deadLetters.should.deep.equal([])
    await dovetail.write('note:1', note)
    await inspector.deadLetters.should.deep.equal(['upsert note 1 (422): The title is empty'])
    await inspector.errors.should.deep.equal(['upsert note 1 (422): The title is empty'])
    w.destroy()
  })

  test('shows the peers of each presence room and the sync state of each document', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner, ana)
    w.peer(ben, 'board:1')
    const presence = [dovetail.presence(this, 'board:1')]
    const session = new DocSession({
      connection: dovetail.connection!,
      room: 'note:2',
      doc: 'body',
      handle: yjsEngine().create(),
      storage: new MemoryDocStorage(),
    })
    const docs = [session]
    await render(
      <template>
        <DovetailInspector @dovetail={{dovetail}} @presence={{presence}} @docs={{docs}} />
      </template>,
    )
    const inspector = new InspectorHarness(ember())
    await inspector.docs.should.deep.equal(['note:2 body: syncing'])
    await session.start()
    await inspector.docs.should.deep.equal(['note:2 body: synced'])
    await inspector.peers.should.deep.equal(['board:1: Ben (online)'])
    await session.destroy()
    w.destroy()
  })

  test('takes a connection and a sync client in place of the service', async function () {
    const w = world()
    const dovetail = await w.configure(this.owner)
    const { connection, sync } = dovetail
    await render(
      <template><DovetailInspector @connection={{connection}} @sync={{sync}} /></template>,
    )
    const inspector = new InspectorHarness(ember())
    await inspector.state.should.equal('open')
    await inspector.queued.should.equal(0)
    w.destroy()
  })
})

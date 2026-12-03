import { afterEach, describe, expect, it } from 'vitest'
import { HocuspocusProviderWebsocket } from '@hocuspocus/provider'
import { loroEngine } from '@dovetail-ts/crdt-loro'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { YjsDocHandle } from '@dovetail-ts/crdt-yjs'
import { EngineError, PACKAGE_NAME, hocuspocusSync, kinds } from '../src/index.ts'
import type { HocuspocusSync } from '../src/index.ts'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

/** A socket that does not connect, so no test opens a network connection. */
function idleSocket(): HocuspocusProviderWebsocket {
  const socket = new HocuspocusProviderWebsocket({ url: 'ws://127.0.0.1:1', autoConnect: false })
  cleanups.push(() => socket.destroy())
  return socket
}

function track(sync: HocuspocusSync): HocuspocusSync {
  cleanups.push(() => sync.destroy())
  return sync
}

it('exports its package name', () => {
  expect(PACKAGE_NAME).toBe('@dovetail-ts/hocuspocus')
})

it('supports doc sync and presence', () => {
  expect(kinds).toEqual(['DocSync', 'Presence'])
})

it('refuses a document of an engine that is not Yjs (ADR 0002)', () => {
  const handle = loroEngine().create()
  cleanups.push(() => handle.destroy())
  const make = () => hocuspocusSync(handle, { name: 'doc-1', websocketProvider: idleSocket() })
  expect(make).toThrow(EngineError)
  expect(make).toThrow(
    'The Hocuspocus adapter supports the Yjs engine only. This document uses the "loro" engine.',
  )
})

describe('with a Yjs document', () => {
  it('gives the Yjs document and its awareness to the provider', () => {
    const handle = yjsEngine().create()
    cleanups.push(() => handle.destroy())
    const sync = track(hocuspocusSync(handle, { name: 'doc-1', websocketProvider: idleSocket() }))
    expect(sync.provider.document).toBe(handle.doc)
    sync.provider.awareness?.setLocalState({ user: 'ann' })
    expect(handle.awareness.getLocalState()).toEqual({ user: 'ann' })
  })

  it('sends the local changes of the handle', () => {
    const handle = yjsEngine().create()
    cleanups.push(() => handle.destroy())
    const sync = track(hocuspocusSync(handle, { name: 'doc-1', websocketProvider: idleSocket() }))
    expect(sync.provider.hasUnsyncedChanges).toBe(false)
    handle.map('notes').set('title', 'Hello')
    expect(sync.provider.hasUnsyncedChanges).toBe(true)
  })

  it('keeps the handle and its awareness usable after destroy', () => {
    const handle: YjsDocHandle = yjsEngine().create()
    cleanups.push(() => handle.destroy())
    const sync = hocuspocusSync(handle, { name: 'doc-1', websocketProvider: idleSocket() })
    handle.awareness.setLocalState({ user: 'ann' })
    sync.destroy()

    // The provider removes the local state at destroy, so the peers see that this client left.
    expect(handle.awareness.getLocalState()).toBeNull()
    handle.awareness.setLocalState({ user: 'ann', typing: true })
    expect(handle.awareness.getLocalState()).toEqual({ user: 'ann', typing: true })
    handle.map('notes').set('title', 'Still here')
    expect(handle.map('notes').get('title')).toBe('Still here')
    expect(sync.provider.hasUnsyncedChanges).toBe(false)
  })
})

// The live test runs only when HOCUSPOCUS_URL names a Hocuspocus server, as
// `ws://127.0.0.1:1234`. The default gate does not set it, so it does not collect this block.
const LIVE_URL = process.env['HOCUSPOCUS_URL']
if (LIVE_URL) {
  describe('live: a Hocuspocus server', () => {
    it('syncs a change and a presence state between two clients', async () => {
      const name = `dovetail-${Date.now()}`
      const [ann, bob] = [yjsEngine().create(), yjsEngine().create()]
      cleanups.push(
        () => ann.destroy(),
        () => bob.destroy(),
      )
      track(hocuspocusSync(ann, { name, url: LIVE_URL }))
      track(hocuspocusSync(bob, { name, url: LIVE_URL }))

      ann.map('notes').set('title', 'Live')
      ann.awareness.setLocalState({ user: 'ann' })
      await until(() => bob.map('notes').get('title') === 'Live')
      await until(() =>
        [...bob.awareness.getStates().values()].some(state => state['user'] === 'ann'),
      )
    }, 20_000)
  })
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 150 && !check(); i++) await new Promise(r => setTimeout(r, 100))
  expect(check()).toBe(true)
}

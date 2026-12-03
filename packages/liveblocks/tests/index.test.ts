import { afterEach, describe, expect, it } from 'vitest'
import { createClient } from '@liveblocks/client'
import type { Room, User } from '@liveblocks/client'
import type { DocAwareness, JsonObject } from '@dovetail-ts/crdt'
import { loroEngine } from '@dovetail-ts/crdt-loro'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import type { FeedMessage, StoreOp } from '@dovetail-ts/protocol'
import {
  EngineError,
  PACKAGE_NAME,
  kinds,
  liveblocksPresence,
  liveblocksStoreFeed,
  liveblocksSync,
} from '../src/index.ts'
import type { LiveblocksRoom, RoomEvent } from '../src/index.ts'

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

// A compile-time check: a real Liveblocks room is a `LiveblocksRoom`.
const roomFits: Room extends LiveblocksRoom ? true : false = true
// The same with a Presence type of the host that has the presence field of Dovetail.
const typedRoomFits: Room<{ cursor: null; dovetail: JsonObject | null }> extends LiveblocksRoom
  ? true
  : false = true

/** A room that the test drives, with the parts of a Liveblocks room that the adapter uses. */
class FakeRoom implements LiveblocksRoom {
  readonly id = 'notes-42'
  presence: Record<string, unknown> = {}
  #events = new Set<(message: RoomEvent) => void>()
  #others = new Set<(others: readonly User[]) => void>()

  updatePresence(patch: JsonObject): void {
    this.presence = { ...this.presence, ...patch }
  }
  subscribe(type: 'event', listener: (message: RoomEvent) => void): () => void
  subscribe(type: 'others', listener: (others: readonly User[]) => void): () => void
  subscribe(
    type: 'event' | 'others',
    listener: ((message: RoomEvent) => void) | ((others: readonly User[]) => void),
  ): () => void {
    const set = (type === 'event' ? this.#events : this.#others) as Set<typeof listener>
    set.add(listener)
    return () => set.delete(listener)
  }
  emitEvent(message: RoomEvent): void {
    for (const listener of this.#events) listener(message)
  }
  others: readonly User[] = []
  getOthers(): readonly User[] {
    return this.others
  }
  emitOthers(others: readonly User[]): void {
    this.others = others
    for (const listener of this.#others) listener(others)
  }
  get listeners(): number {
    return this.#events.size + this.#others.size
  }
}

/** One other user of the room, with every field of a Liveblocks `User`. */
const other = (connectionId: number, presence: User['presence']): User => ({
  connectionId,
  id: `user-${connectionId}`,
  info: undefined,
  presence,
  canWrite: true,
  canComment: true,
})

it('exports its package name', () => {
  expect(PACKAGE_NAME).toBe('@dovetail-ts/liveblocks')
  expect(roomFits).toBe(true)
  expect(typedRoomFits).toBe(true)
})

it('supports the store feed, doc sync and presence', () => {
  expect(kinds).toEqual(['StoreFeed', 'DocSync', 'Presence'])
})

it('refuses a document of an engine that is not Yjs for doc sync (ADR 0002)', () => {
  const handle = loroEngine().create()
  cleanups.push(() => handle.destroy())
  const client = createClient({ publicApiKey: 'pk_test_unit' })
  const { room, leave } = client.enterRoom('notes-42', { initialPresence: {}, autoConnect: false })
  cleanups.push(leave)
  expect(() => liveblocksSync(room, handle)).toThrow(EngineError)
  expect(() => liveblocksSync(room, handle)).toThrow(
    'The Liveblocks adapter supports the Yjs engine only. This document uses the "loro" engine.',
  )
})

describe('liveblocksStoreFeed', () => {
  const upsert: StoreOp = {
    op: 'upsert',
    document: { data: { type: 'note', id: '1', attributes: { title: 'Hello' } } },
  }
  const feed: FeedMessage = { type: 'feed', room: 'notes-42', cursor: '7', ops: [upsert] }

  function start() {
    const room = new FakeRoom()
    const applied: StoreOp[] = []
    const stop = liveblocksStoreFeed(room, { apply: op => applied.push(op) })
    cleanups.push(stop)
    return { room, applied, stop }
  }

  it('applies the ops of a feed message that the server broadcast', () => {
    const { room, applied } = start()
    // An event from the REST API of Liveblocks has the connection id -1 and no user.
    room.emitEvent({ connectionId: -1, user: null, event: JSON.parse(JSON.stringify(feed)) })
    expect(applied).toEqual([upsert])
  })

  it('ignores a feed message from another client of the room', () => {
    const { room, applied } = start()
    room.emitEvent({ connectionId: 3, user: other(3, {}), event: JSON.parse(JSON.stringify(feed)) })
    expect(applied).toEqual([])
  })

  it('ignores an event that is not a valid feed message', () => {
    const { room, applied } = start()
    room.emitEvent({ connectionId: -1, user: null, event: { type: 'EMOJI', emoji: 'fire' } })
    room.emitEvent({
      connectionId: -1,
      user: null,
      event: { type: 'feed', room: 'notes-42', cursor: '8', ops: [{ op: 'upsert' }] },
    })
    expect(applied).toEqual([])
  })

  it('ignores a feed message of another room', () => {
    const { room, applied } = start()
    const message = { ...feed, room: 'other' }
    room.emitEvent({ connectionId: -1, user: null, event: JSON.parse(JSON.stringify(message)) })
    expect(applied).toEqual([])
  })

  it('stops', () => {
    const { room, stop } = start()
    stop()
    expect(room.listeners).toBe(0)
  })
})

describe('liveblocksPresence', () => {
  function start(others: readonly User[] = []) {
    const handle = yjsEngine().create()
    cleanups.push(() => handle.destroy())
    const room = new FakeRoom()
    room.others = others
    const stop = liveblocksPresence(room, handle.awareness)
    cleanups.push(stop)
    return { handle, room, stop, awareness: handle.awareness }
  }

  const remote = (awareness: DocAwareness) =>
    Object.fromEntries([...awareness.getStates()].filter(([id]) => id !== awareness.clientId))

  it('puts the local state in the presence of the room', () => {
    const { room, awareness } = start()
    awareness.setLocalState({ user: 'ann', typing: false })
    awareness.setLocalStateField('typing', true)
    expect(room.presence).toEqual({ dovetail: { user: 'ann', typing: true } })
  })

  it('applies the presence of the others to the awareness', () => {
    const { room, awareness } = start()
    room.emitOthers([other(3, { dovetail: { user: 'bob' } }), other(4, { cursor: null })])
    expect(remote(awareness)).toEqual({ '3': { user: 'bob' } })
    room.emitOthers([other(3, { dovetail: { user: 'bob', typing: true } })])
    expect(remote(awareness)).toEqual({ '3': { user: 'bob', typing: true } })
  })

  it('applies the presence of the users that are in the room before it starts', () => {
    const { awareness } = start([other(5, { dovetail: { user: 'cid' } })])
    expect(remote(awareness)).toEqual({ '5': { user: 'cid' } })
  })

  it('removes the state of a user that left', () => {
    const { room, awareness } = start()
    room.emitOthers([other(3, { dovetail: { user: 'bob' } })])
    room.emitOthers([])
    expect(remote(awareness)).toEqual({})
  })

  it('does not send a remote state back to the room', () => {
    const { room } = start()
    const before = room.presence
    room.emitOthers([other(3, { dovetail: { user: 'bob' } })])
    expect(room.presence).toBe(before)
  })

  it('stops, removes the remote states and clears the local presence', () => {
    const { room, awareness, stop } = start()
    awareness.setLocalState({ user: 'ann' })
    room.emitOthers([other(3, { dovetail: { user: 'bob' } })])
    stop()
    expect(room.listeners).toBe(0)
    expect(remote(awareness)).toEqual({})
    expect(room.presence).toEqual({ dovetail: null })
    awareness.setLocalState({ user: 'ann', typing: true })
    expect(room.presence).toEqual({ dovetail: null })
  })
})

// The live test runs only when LIVEBLOCKS_PUBLIC_KEY has a public key of a Liveblocks project
// (`pk_...`). The default gate does not set it.
const LIVE_KEY = process.env['LIVEBLOCKS_PUBLIC_KEY']
if (LIVE_KEY) {
  describe('live: Liveblocks', () => {
    it('syncs a change and a presence state between two clients', async () => {
      const roomId = `dovetail-${Date.now()}`
      const [ann, bob] = [yjsEngine().create(), yjsEngine().create()]
      cleanups.push(
        () => ann.destroy(),
        () => bob.destroy(),
      )
      for (const handle of [ann, bob]) {
        const client = createClient({ publicApiKey: LIVE_KEY })
        const { room, leave } = client.enterRoom(roomId, { initialPresence: {} })
        const provider = liveblocksSync(room, handle)
        const stop = liveblocksPresence(room, handle.awareness)
        cleanups.push(() => {
          stop()
          provider.destroy()
          leave()
        })
      }
      ann.map('notes').set('title', 'Live')
      ann.awareness.setLocalState({ user: 'ann' })
      await until(() => bob.map('notes').get('title') === 'Live')
      await until(() =>
        [...bob.awareness.getStates().values()].some(state => state['user'] === 'ann'),
      )
    }, 30_000)
  })
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 250 && !check(); i++) await new Promise(r => setTimeout(r, 100))
  expect(check()).toBe(true)
}

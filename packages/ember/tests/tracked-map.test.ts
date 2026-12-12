import { describe, expect, it } from 'vitest'
import { createCache, getValue } from '@glimmer/tracking/primitives/cache'
import type { JsonValue, SharedMap } from '@dovetail-ts/crdt'
import { TrackedSharedMap } from '../src/tracked-map.ts'

/** A SharedMap in memory. `remote` changes it as a peer would. */
function fakeMap() {
  const values = new Map<string, JsonValue>()
  const listeners = new Set<(keys: string[], origin: unknown) => void>()
  const emit = (key: string, origin: unknown) => {
    for (const listener of [...listeners]) listener([key], origin)
  }
  const map: SharedMap = {
    get: key => values.get(key),
    set: (key, value, origin) => {
      values.set(key, value)
      emit(key, origin)
    },
    delete: (key, origin) => {
      values.delete(key)
      emit(key, origin)
    },
    entries: () => [...values.entries()],
    onChange: listener => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return { map, remote: (key: string, value: JsonValue) => map.set(key, value, 'remote') }
}

describe('TrackedSharedMap', () => {
  it('reads the shared map, and a remote change invalidates each read', () => {
    const { map: shared, remote } = fakeMap()
    const map = new TrackedSharedMap(shared)
    const title = createCache(() => map.get('a'))
    const count = createCache(() => map.size)
    expect(getValue(title)).toBeUndefined()
    expect(getValue(count)).toBe(0)
    remote('a', 'Plan')
    expect(getValue(title)).toBe('Plan')
    expect(getValue(count)).toBe(1)
    expect(map.has('a')).toBe(true)
    expect(map.entries()).toEqual([['a', 'Plan']])
    expect(map.keys()).toEqual(['a'])
  })

  it('writes to the shared map with an origin, and stops at destroy', () => {
    const { map: shared } = fakeMap()
    const origins: unknown[] = []
    shared.onChange((_keys, origin) => origins.push(origin))
    const map = new TrackedSharedMap(shared)
    const title = createCache(() => map.get('a'))
    map.set('a', 'One', 'me')
    expect(getValue(title)).toBe('One')
    map.delete('a', 'me')
    expect(getValue(title)).toBeUndefined()
    expect(origins).toEqual(['me', 'me'])
    map.destroy()
    shared.set('a', 'Two')
    expect(getValue(title)).toBeUndefined()
  })
  it('is a shared map too, so a Lattice map source reads it and its reads are tracked', () => {
    const { map: shared, remote } = fakeMap()
    // A `TrackedSharedMap` fits the `SharedMap` type, as `mapSource` of the Lattice entry needs.
    const map: SharedMap = new TrackedSharedMap(shared)
    const changes: string[][] = []
    const stop = map.onChange(keys => changes.push(keys))
    const titles = createCache(() => map.entries().map(([, title]) => title))
    expect(getValue(titles)).toEqual([])
    remote('a', 'Plan')
    expect(getValue(titles)).toEqual(['Plan'])
    expect(changes).toEqual([['a']])
    stop()
    remote('b', 'Next')
    expect(changes).toEqual([['a']])
  })
})

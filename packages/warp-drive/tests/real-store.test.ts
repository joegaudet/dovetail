// The store sink on a real WarpDrive `Store` (`useRecommendedStore` with the JSON:API cache).
// The root Vitest config compiles the WarpDrive macros, so the store loads in Node.
import { describe, expect, it } from 'vitest'
import { useRecommendedStore } from '@warp-drive/core'
import { setupSignals } from '@warp-drive/core/configure'
import { JSONAPICache } from '@warp-drive/json-api'
import { OptimisticLedger } from '@dovetail-ts/core'
import type { JsonApiDocument } from '@dovetail-ts/protocol'
import { storeSink } from '../src/index.ts'

// A framework gives the signal hooks. With no framework, no-op hooks fit: a record reads its
// fields from the cache each time.
setupSignals(() => ({
  createSignal: () => ({}),
  consumeSignal: () => {},
  notifySignal: () => {},
  createMemo: (_object, _key, fn) => fn,
  willSyncFlushWatchers: () => false,
}))

function realStore() {
  const Store = useRecommendedStore({
    cache: JSONAPICache,
    schemas: [
      {
        type: 'note',
        identity: { kind: '@id', name: 'id' },
        fields: [{ kind: 'field', name: 'title' }],
      },
    ],
  })
  return new Store()
}

const doc = (id: string, title: string): JsonApiDocument => ({
  data: { type: 'note', id, attributes: { title } },
})

const title = (store: ReturnType<typeof realStore>, id: string) =>
  (store.peekRecord('note', id) as { title?: string } | null)?.title

describe('storeSink on a real WarpDrive store', () => {
  it('pushes an upsert, and the record has the attributes', () => {
    const store = realStore()
    const sink = storeSink(store)
    sink.apply({ op: 'upsert', document: doc('1', 'A') })
    expect(title(store, '1')).toBe('A')
    sink.apply({ op: 'upsert', document: doc('1', 'B') })
    expect(title(store, '1')).toBe('B')
  })

  it('unloads the record of a delete, and does nothing when the store does not have it', () => {
    const store = realStore()
    const sink = storeSink(store)
    sink.apply({ op: 'upsert', document: doc('1', 'A') })
    sink.apply({ op: 'delete', ref: { type: 'note', id: '1' } })
    sink.apply({ op: 'delete', ref: { type: 'note', id: '2' } })
    expect(store.peekRecord('note', '1')).toBeNull()
  })

  it('peeks the resource of a record from the cache', () => {
    const store = realStore()
    const sink = storeSink(store)
    sink.apply({ op: 'upsert', document: doc('1', 'A') })
    expect(sink.peek?.({ type: 'note', id: '1' })).toMatchObject({
      type: 'note',
      id: '1',
      attributes: { title: 'A' },
    })
    expect(sink.peek?.({ type: 'note', id: '2' })).toBeUndefined()
  })

  it('works with the ledger: a reject of an edit puts back the loaded record', () => {
    const store = realStore()
    storeSink(store).apply({ op: 'upsert', document: doc('1', 'Loaded') })
    const ledger = new OptimisticLedger(storeSink(store))
    ledger.apply('w1', { op: 'upsert', document: doc('1', 'Edit') })
    expect(title(store, '1')).toBe('Edit')
    ledger.reject('w1', 422, [])
    expect(title(store, '1')).toBe('Loaded')
  })
})

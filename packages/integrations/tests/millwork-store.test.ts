// The Millwork codec on a real WarpDrive `Store`, with the Transformations of
// `@millwork-ts/warp-drive`. The root Vitest config compiles the WarpDrive macros.
import { afterEach, describe, expect, it } from 'vitest'
import { money, onInvalid } from '@millwork-ts/core'
import { transformations, valueField } from '@millwork-ts/warp-drive'
import { useRecommendedStore } from '@warp-drive/core'
import { setupSignals } from '@warp-drive/core/configure'
import { JSONAPICache } from '@warp-drive/json-api'
import { OptimisticLedger } from '@dovetail-ts/core'
import type { JsonApiDocument } from '@dovetail-ts/protocol'
// The integrations package does not depend on the WarpDrive package, so the test imports its source.
import { storeSink } from '../../warp-drive/src/index.ts'
import { millworkCodec } from '../src/millwork.ts'

// A framework gives the signal hooks. With no framework, no-op hooks fit.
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
        type: 'invoice',
        identity: { kind: '@id', name: 'id' },
        fields: [
          { kind: 'field', name: 'title' },
          valueField('total', 'money', { wire: 'decimal' }),
        ],
      },
    ],
    transformations: transformations(),
  })
  return new Store()
}

const invoice = (total: unknown): JsonApiDocument => ({
  data: { type: 'invoice', id: '1', attributes: { title: 'March', total } as never },
})

const codec = millworkCodec({ invoice: { total: [money, { wire: 'decimal' }] } })

afterEach(() => onInvalid(undefined))

describe('millworkCodec on a real WarpDrive store', () => {
  it('stores the wire form, and the record hydrates it with the Millwork Transformation', () => {
    const store = realStore()
    const sink = storeSink(store, { codec })
    sink.apply({ op: 'upsert', document: invoice({ amount: 19.9, currency: 'USD' }) })
    expect(sink.peek?.({ type: 'invoice', id: '1' })?.attributes?.['total']).toEqual({
      amount: '19.90',
      currency: 'USD',
    })
    const record = store.peekRecord('invoice', '1') as { total: unknown }
    expect(record.total).toMatchObject({ amount: 1990n, currency: 'USD', scale: 2 })
  })

  it('makes a bad value null in the store, and reports it to onInvalid', () => {
    const reports: unknown[] = []
    onInvalid(report => void reports.push(report))
    const store = realStore()
    const sink = storeSink(store, { codec })
    sink.apply({ op: 'upsert', document: invoice('lots') })
    expect(sink.peek?.({ type: 'invoice', id: '1' })?.attributes?.['total']).toBeNull()
    expect(reports).toHaveLength(1)
  })

  it('puts back the loaded value when the server rejects an optimistic write', () => {
    const store = realStore()
    const ledger = new OptimisticLedger(storeSink(store, { codec }))
    const total = () => (store.peekRecord('invoice', '1') as { total: { amount: bigint } }).total
    ledger.receive({ op: 'upsert', document: invoice({ amount: 10, currency: 'USD' }) })
    expect(total().amount).toBe(1000n)
    ledger.apply('w1', { op: 'upsert', document: invoice({ amount: 12.5, currency: 'USD' }) })
    expect(total().amount).toBe(1250n)
    ledger.reject('w1', 422, [{ title: 'Too much' }])
    expect(total().amount).toBe(1000n)
  })
})

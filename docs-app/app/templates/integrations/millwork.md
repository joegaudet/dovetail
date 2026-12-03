# Millwork

`@dovetail-ts/integrations/millwork` connects the Millwork codecs and shapes to the store feed of
`@dovetail-ts/warp-drive`. Install `@millwork-ts/core`.

## millworkCodec

`millworkCodec(map)` is a `DocumentCodec` for `storeSink(store, { codec })`. The map gives the
codecs of the attributes, by record type and attribute name. A codec with options is a pair:
`[money, { wire: 'decimal' }]`.

```ts
import { money, uuid } from '@millwork-ts/core'
import { millworkCodec } from '@dovetail-ts/integrations/millwork'
import { storeSink } from '@dovetail-ts/warp-drive'

const codec = millworkCodec({
  invoice: { total: [money, { wire: 'decimal' }], payer: uuid },
})
const sink = storeSink(store, { codec })
```

- For each listed attribute of each resource (in `data` and in `included`), the codec runs
  `serialize(hydrate(raw))`. The store then gets one wire form.
- WarpDrive keeps raw JSON in its cache, and the schema fields hydrate on read. So the codec does
  not put hydrated values in the store.
- A value that is not valid becomes `null`, and Millwork reports it to `onInvalid`.
- The codec gives the same document when it runs on its own output. This is necessary, because
  the ledger pushes a rollback through the sink again.

## rollbackShapes

A Millwork shape keeps the local edit of the user over the remote value. When the server rejects
a write, the ledger puts the server state back in the store, but the shape keeps the edit.
`rollbackShapes(ledger, shapesOf)` calls `rollback()` on the shapes of each record of a new
ledger error.

```ts
import { rollbackShapes } from '@dovetail-ts/integrations/millwork'

const stop = rollbackShapes(sync.ledger, ref =>
  ref.type === 'order' && ref.id === draft.id ? [draft.shipTo, draft.items] : [],
)
```

- Give it `sync.ledger`. `shapesOf(ref)` gives the shapes (or shape arrays) of a record that the
  app shows, for example the shape fields of a `checkout` copy. The ledger does not know the
  records, so the app gives them.
- `sync.retry(id)` dismisses an error and sends the write again with the same id. So the binding
  compares with the errors of the last change, and a new reject of the retry rolls back again.
- It gives a function that stops it.

Read [Optimistic updates](../features/optimistic-updates.md) for the ledger and its errors.

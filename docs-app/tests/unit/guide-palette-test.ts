import { module, test } from 'qunit'
import { entriesOf } from 'docs-app/guide-palette'

const PAGE = [
  '# The offline queue and tabs',
  '',
  'Each write goes in a **queue** in IndexedDB.',
  '',
  '```ts',
  '# a comment in code, not a heading',
  '```',
  '',
  '## The `sync` state',
  '',
  'Read the [badge](../features/connection.md) for the state.',
  '',
  '### Retries and dead letters',
].join('\n')

module('Unit | guide palette', function () {
  test('a page gives one entry, and each h2 and h3 one more', function (assert) {
    assert.deepEqual(entriesOf('features/offline-queue.md', PAGE), [
      {
        id: '/features/offline-queue.md',
        title: 'The offline queue and tabs',
        page: 'The offline queue and tabs',
        text: 'Each write goes in a queue in IndexedDB.',
      },
      {
        id: '/features/offline-queue.md#the-sync-state',
        title: 'The sync state',
        page: 'The offline queue and tabs',
        text: 'Read the badge for the state.',
      },
      {
        id: '/features/offline-queue.md#retries-and-dead-letters',
        title: 'Retries and dead letters',
        page: 'The offline queue and tabs',
        text: '',
      },
    ])
  })
})

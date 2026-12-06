// The in-page server of the notification stories and tests.
import { module, test } from 'qunit'
import { ember } from '@harnessed-ts/ember'
import { FakeClock, RecordedHarness } from '@dovetail-ts/test-support'
import { demo } from 'test-app/stories/notifications/demo'
import { settle } from './settle.ts'

module('Notifications | the demo server', function () {
  test('has an authorize hook, so it writes no warning', async function () {
    const warnings: string[] = []
    const clock = new FakeClock(Date.parse('2026-12-03T10:00:00Z'))
    const d = demo({ clock, onWarning: message => warnings.push(message) })
    try {
      await d.ready
      await settle(clock)
      // The warnings are not on the page, so a RecordedHarness reads them.
      await RecordedHarness.of(ember(), () => warnings)
        .value()
        .should.deep.equal([])
    } finally {
      d.stop()
    }
  })
})

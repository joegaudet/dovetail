// The in-page server of the notification stories and tests.
import { module, test } from 'qunit'
import { FakeClock } from '@dovetail-ts/test-support'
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
      // A plain value: the pattern of the demo test, as no harness reads it.
      if (warnings.length > 0) throw new Error(`The demo server warned: ${warnings.join(' ')}`)
    } finally {
      d.stop()
    }
  })
})

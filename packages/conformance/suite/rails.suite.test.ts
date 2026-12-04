// The conformance cases against the Rails gem over a real ActionCable server. The global setup
// (rails-server.ts) starts the dummy app.
import { describe, inject, it } from 'vitest'
import { CableTransport } from '../../transport-cable/src/index.ts'
import { conformanceCases, runCase, transportWire } from '../src/index.ts'

// @rails/actioncable listens for `visibilitychange` on the global scope, as in a browser. Node
// has no such listener, so the suite gives one. (jsdom does not fit: its Event class breaks the
// WebSocket of Node.)
const scope = new EventTarget()
globalThis.addEventListener ??= scope.addEventListener.bind(scope)
globalThis.removeEventListener ??= scope.removeEventListener.bind(scope)

describe('the Rails gem over ActionCable', () => {
  for (const c of conformanceCases()) {
    it(`${c.id}: ${c.title}`, () =>
      runCase(c, () => transportWire(new CableTransport({ url: inject('cableUrl') }))))
  }
})

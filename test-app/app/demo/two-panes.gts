// The live demo of the marketing page: Ana and Ben side by side (stacked on a phone), each with
// an own client on one in-page server. A comment of one user makes a toast and an unread count
// for the other user, through the toast bridge and the Joinery Toaster.
import type { TOC } from '@ember/component/template-only'
import { Toaster } from '@ember-joinery/ember'
import { ToastBridge } from '@dovetail-ts/notifications'
import type { Demo } from './model.ts'
import Pane from './pane.gts'
import './demo.css'

/** The sync events that make no toast: one Toaster cannot tell which pane went offline. */
const MUTE = ['offline', 'online']

export interface TwoPanesSignature {
  /** The demo: the route makes it, a test makes its own. */
  Args: { demo: Demo }
}

const TwoPanes: TOC<TwoPanesSignature> = <template>
  <div class="demo">
    <p class="demo-hint">
      Type in one note, point at it, or add a comment. Turn on Offline in one pane, make changes,
      then turn it off again.
    </p>
    <div class="demo-panes">
      <Pane @pane={{@demo.ana}} data-test-demo-pane-ana />
      <Pane @pane={{@demo.ben}} data-test-demo-pane-ben />
    </div>
    <ToastBridge @inbox={{@demo.ana.inbox}} @mute={{MUTE}} />
    <ToastBridge @inbox={{@demo.ben.inbox}} @mute={{MUTE}} />
    <Toaster />
  </div>
</template>

export default TwoPanes

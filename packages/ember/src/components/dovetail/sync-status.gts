import Component from '@glimmer/component'
import { service } from '@ember/service'
import type DovetailService from '../../services/dovetail.ts'
import { syncStatus } from '../../status.ts'
import type { ConnectionStatus } from '../../status.ts'
import StatusDot from '../../-private/status-dot.gts'
import { translate } from '../../i18n.ts'

export interface SyncStatusSignature {
  Args: {
    /** The connection status. The default is the status of the `dovetail` service. */
    status?: ConnectionStatus
    /** The count of queued writes. The default is the count of the `dovetail` service. */
    queued?: number
  }
  Element: HTMLParagraphElement
}

/**
 * Whether the local changes reached the server: `Saved`, `Syncing 3 changes` or
 * `Offline: 3 changes wait`. It is a live region.
 */
export default class SyncStatus extends Component<SyncStatusSignature> {
  @service('dovetail') declare dovetail: DovetailService

  get view() {
    return syncStatus(
      this.args.status ?? this.dovetail.status,
      this.args.queued ?? this.dovetail.queued,
      (message, values) => translate(this, message, values),
    )
  }

  get dot(): string {
    return { saved: 'online', syncing: 'reconnecting', offline: 'offline' }[this.view.state]
  }

  <template>
    <p
      role='status'
      data-test-dovetail-sync-status
      data-state={{this.view.state}}
      style='display: inline-flex; align-items: center; gap: 0.5rem; margin: 0; font-size: 0.875rem; color: var(--muted-foreground)'
      ...attributes
    >
      <StatusDot @status={{this.dot}} />
      {{this.view.text}}
    </p>
  </template>
}

import Component from '@glimmer/component'
import { service } from '@ember/service'
import { Badge } from '@ember-joinery/ember'
import type DovetailService from '../../services/dovetail.ts'
import { connectionLabel } from '../../status.ts'
import type { ConnectionStatus } from '../../status.ts'
import StatusDot from '../../-private/status-dot.gts'
import { translate } from '../../i18n.ts'

export interface ConnectionBadgeSignature {
  Args: {
    /** The status to show. The default is the status of the `dovetail` service. */
    state?: ConnectionStatus
    /** The count of queued writes. The default is the count of the `dovetail` service. */
    queued?: number
  }
  Element: HTMLElement
}

/**
 * The state of the connection, and the count of queued writes: `Online`, `Reconnecting` or
 * `Offline · 3 queued`. It is a live region, so a screen reader reads each change.
 */
export default class ConnectionBadge extends Component<ConnectionBadgeSignature> {
  @service('dovetail') declare dovetail: DovetailService

  get state(): ConnectionStatus {
    return this.args.state ?? this.dovetail.status
  }

  get queued(): number {
    return this.args.queued ?? this.dovetail.queued
  }

  get label(): string {
    return connectionLabel(this.state, this.queued, (message, values) =>
      translate(this, message, values),
    )
  }

  get variant() {
    return this.state === 'online' ? 'secondary' : 'outline'
  }

  <template>
    <Badge
      @variant={{this.variant}}
      role='status'
      data-test-dovetail-connection-badge
      data-state={{this.state}}
      data-queued={{this.queued}}
      ...attributes
    >
      <StatusDot @status={{this.state}} />
      {{this.label}}
    </Badge>
  </template>
}

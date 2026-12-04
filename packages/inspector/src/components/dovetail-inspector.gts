import Component from '@glimmer/component'
import type Owner from '@ember/owner'
import { registerDestructor } from '@ember/destroyable'
import { Badge, Card } from '@ember-joinery/ember'
import type { Connection, LedgerError, PresencePeer } from '@dovetail-ts/core'
import { InspectorModel } from '../model.ts'
import type {
  DocLike,
  InspectorSnapshot,
  InspectorSources,
  PresenceLike,
  SyncLike,
} from '../model.ts'

export interface DovetailInspectorSignature {
  Args: {
    /** The `dovetail` service of `@dovetail-ts/ember`. */
    dovetail?: InspectorSources['dovetail']
    /** A connection, in place of the one of the service. */
    connection?: Connection | undefined
    /** A sync client, in place of the one of the service. */
    sync?: SyncLike | undefined
    /** The presence rooms to show, for example `dovetail.presence(owner, room)`. */
    presence?: readonly PresenceLike[]
    /** The doc sessions to show. */
    docs?: readonly DocLike[]
    /** Plain data in place of the live objects, for example in a story. */
    snapshot?: InspectorSnapshot
  }
  Element: HTMLElement
}

/** `upsert note 1`, `delete note 1` or `upsert 3 records`. */
function describeOp(op: LedgerError['op']): string {
  if (op.op === 'delete') return `delete ${op.ref.type} ${op.ref.id}`
  const data = op.document.data
  if (Array.isArray(data)) return `upsert ${data.length} records`
  return data ? `upsert ${data.type} ${data.id}` : 'upsert'
}

/** A refused write: `upsert note 1 (422): The title is empty`. */
function describeRefusal(refusal: Pick<LedgerError, 'op' | 'status' | 'errors'>): string {
  const first = refusal.errors[0]
  return `${describeOp(refusal.op)} (${refusal.status}): ${first?.detail ?? first?.title ?? 'refused'}`
}

/** `note:1 @ 3 (2 holders)`, or `note:1 (1 holder)` with no cursor. */
const roomText = (room: string, cursor: string | undefined, holders: number) =>
  `${cursor === undefined ? room : `${room} @ ${cursor}`} (${holders} ${holders === 1 ? 'holder' : 'holders'})`

const peerText = (room: string, peer: PresencePeer) => `${room}: ${peer.user.name} (${peer.status})`

const docText = (room: string, doc: string, synced: boolean) =>
  `${room} ${doc}: ${synced ? 'synced' : 'syncing'}`

/**
 * A development panel for Dovetail: the connection state and its transitions, the rooms, the
 * write queue, the dead letters, the ledger errors, the presence peers and the sync state of
 * each document. The arguments are read once, when the panel renders.
 */
export default class DovetailInspector extends Component<DovetailInspectorSignature> {
  readonly model: InspectorModel | undefined

  constructor(owner: Owner, args: DovetailInspectorSignature['Args']) {
    super(owner, args)
    if (args.snapshot) return
    const model = new InspectorModel(args)
    this.model = model
    registerDestructor(this, () => model.destroy())
  }

  get view(): InspectorSnapshot {
    return this.args.snapshot ?? this.model!
  }

  get state(): string {
    return this.view.connection?.state ?? 'none'
  }

  <template>
    <section
      aria-label='Dovetail inspector'
      data-test-dovetail-inspector
      data-state={{this.state}}
      data-queued={{if this.view.sync this.view.sync.queued 0}}
      style='display: grid; gap: 0.75rem'
      ...attributes
    >
      <Card @size='sm' as |c|>
        <c.Header>
          <c.Title>Connection</c.Title>
          <c.Action><Badge @variant='outline'>{{this.state}}</Badge></c.Action>
        </c.Header>
        <c.Content>
          {{#if this.view.connection}}
            <p>Attempt
              {{this.view.connection.attempt}}{{#if this.view.connection.session}}, session
                {{this.view.connection.session}}{{/if}}</p>
          {{/if}}
          <h3>Transitions</h3>
          <ol>
            {{#each this.view.history as |t|}}
              <li data-test-dovetail-inspector-transition>{{t.event}}: {{t.from}} → {{t.to}}</li>
            {{else}}
              <li>None</li>
            {{/each}}
          </ol>
          <h3>Rooms</h3>
          <ul>
            {{#each this.view.rooms as |r|}}
              <li data-test-dovetail-inspector-room data-holders={{r.holders}}>{{roomText
                  r.room
                  r.cursor
                  r.holders
                }}</li>
            {{else}}
              <li>None</li>
            {{/each}}
          </ul>
        </c.Content>
      </Card>
      <Card @size='sm' as |c|>
        <c.Header>
          <c.Title>Queue</c.Title>
          <c.Action><Badge @variant='secondary'>{{if this.view.sync this.view.sync.queued 0}}
              queued</Badge></c.Action>
        </c.Header>
        <c.Content>
          <h3>Dead letters</h3>
          <ul>
            {{#each this.view.sync.deadLetters as |letter|}}
              <li data-test-dovetail-inspector-dead-letter>{{describeRefusal letter}}</li>
            {{else}}
              <li>None</li>
            {{/each}}
          </ul>
          <h3>Ledger errors</h3>
          <ul>
            {{#each this.view.sync.errors as |error|}}
              <li data-test-dovetail-inspector-error>{{describeRefusal error}}</li>
            {{else}}
              <li>None</li>
            {{/each}}
          </ul>
        </c.Content>
      </Card>
      <Card @size='sm' as |c|>
        <c.Header><c.Title>Presence</c.Title></c.Header>
        <c.Content>
          <ul>
            {{#each this.view.presence as |p|}}
              {{#each p.peers as |peer|}}
                <li data-test-dovetail-inspector-peer>{{peerText p.room peer}}</li>
              {{/each}}
            {{/each}}
          </ul>
        </c.Content>
      </Card>
      <Card @size='sm' as |c|>
        <c.Header><c.Title>Documents</c.Title></c.Header>
        <c.Content>
          <ul>
            {{#each this.view.docs as |d|}}
              <li data-test-dovetail-inspector-doc>{{docText d.room d.doc d.synced}}</li>
            {{else}}
              <li>None</li>
            {{/each}}
          </ul>
        </c.Content>
      </Card>
    </section>
  </template>
}

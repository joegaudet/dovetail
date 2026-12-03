import Component from '@glimmer/component'
import { service } from '@ember/service'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { Button, Empty, Item, ItemGroup } from '@ember-joinery/ember'
import type { DeadLetter } from '@dovetail-ts/core'
import type DovetailService from '../../services/dovetail.ts'
import { describeError, describeWrite } from '../../people.ts'
import { VISUALLY_HIDDEN } from '../../-private/visually-hidden.ts'

export interface DeadLettersSignature {
  Args: {
    /** The refused writes. The default is the dead letters of the `dovetail` service. */
    deadLetters?: readonly DeadLetter[]
    /** Called with the id of a write on Retry. The default is `dovetail.retry(id)`. */
    onRetry?: (id: string) => unknown
    /** Called with the id of a write on Discard. The default is `dovetail.discard(id)`. */
    onDiscard?: (id: string) => unknown
  }
  Element: HTMLElement
}

const summary = (count: number) =>
  count === 0 ? '' : count === 1 ? '1 change failed' : `${count} changes failed`

/**
 * The writes that the server refused, each with the reason, a Retry button and a Discard
 * button. A discard rolls the change back. A hidden live region says the count.
 */
export default class DeadLetters extends Component<DeadLettersSignature> {
  @service('dovetail') declare dovetail: DovetailService

  get letters(): readonly DeadLetter[] {
    return this.args.deadLetters ?? this.dovetail.deadLetters
  }

  retry = (id: string) => void (this.args.onRetry ?? (i => this.dovetail.retry(i)))(id)

  discard = (id: string) => void (this.args.onDiscard ?? (i => this.dovetail.discard(i)))(id)

  <template>
    <section
      aria-label='Failed changes'
      data-test-dovetail-dead-letters
      data-state={{if this.letters.length 'failed' 'empty'}}
      ...attributes
    >
      <p role='status' style={{VISUALLY_HIDDEN}} data-test-dovetail-dead-letters-summary>{{summary
          this.letters.length
        }}</p>
      {{#if this.letters.length}}
        <ItemGroup>
          {{#each this.letters key='id' as |letter|}}
            <Item role='listitem' @variant='outline' @size='sm' as |i|>
              <i.Content>
                <i.Title data-test-dovetail-dead-letter-title>{{describeWrite letter.op}}</i.Title>
                <i.Description data-test-dovetail-dead-letter-reason>
                  {{describeError letter.status letter.errors}}
                </i.Description>
              </i.Content>
              <i.Actions>
                <Button
                  @variant='outline'
                  @size='sm'
                  type='button'
                  data-test-dovetail-retry
                  {{on 'click' (fn this.retry letter.id)}}
                >Retry</Button>
                <Button
                  @variant='ghost'
                  @size='sm'
                  type='button'
                  data-test-dovetail-discard
                  {{on 'click' (fn this.discard letter.id)}}
                >Discard</Button>
              </i.Actions>
            </Item>
          {{/each}}
        </ItemGroup>
      {{else}}
        <Empty as |e|>
          <e.Header>
            <e.Title>No failed changes</e.Title>
            <e.Description>The server accepted each change.</e.Description>
          </e.Header>
        </Empty>
      {{/if}}
    </section>
  </template>
}

import Component from '@glimmer/component'
import { modifier } from 'ember-modifier'
import type { PresencePeer, PresencePointer } from '@dovetail-ts/core'
import type { PresenceSource } from '../../live.ts'
import { relativePointer, safeColor } from '../../people.ts'

export interface LiveCursorsSignature {
  Args: {
    /** The presence of the room. The component sends the local pointer through it. */
    presence: PresenceSource
  }
  Blocks: { default: [] }
  Element: HTMLDivElement
}

/**
 * Puts a pointer at its place in the box. The color of a remote user is not trusted. A custom
 * property takes any value, also `url(...)`, so `safeColor` lets only a hex color through.
 */
const place = modifier((element: HTMLElement, [pointer, color]: [PresencePointer, string]) => {
  element.style.left = `${pointer.x * 100}%`
  element.style.top = `${pointer.y * 100}%`
  element.style.setProperty('--dovetail-cursor', safeColor(color))
})

/**
 * The pointers of the peers over the content of the block, with their names and colors. It
 * sends the local pointer, as a fraction of the size of the box, so that boxes of other sizes
 * show it at the same place. The pointers are decoration for the screen readers.
 */
export default class LiveCursors extends Component<LiveCursorsSignature> {
  track = modifier((element: HTMLElement) => {
    const move = (event: PointerEvent) =>
      this.args.presence.setPointer?.(
        relativePointer(event.clientX, event.clientY, element.getBoundingClientRect()),
      )
    const leave = () => this.args.presence.setPointer?.(null)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerleave', leave)
    return () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerleave', leave)
    }
  })

  get cursors(): (PresencePeer & { pointer: PresencePointer })[] {
    return this.args.presence.state.peers.filter(
      (peer): peer is PresencePeer & { pointer: PresencePointer } => peer.pointer !== null,
    )
  }

  <template>
    <div data-test-dovetail-live-cursors style='position: relative' {{this.track}} ...attributes>
      {{yield}}
      <div
        aria-hidden='true'
        style='position: absolute; inset: 0; pointer-events: none; overflow: hidden'
      >
        {{#each this.cursors key='clientId' as |peer|}}
          <div
            data-test-dovetail-cursor
            data-x={{peer.pointer.x}}
            data-y={{peer.pointer.y}}
            style='position: absolute; display: flex; align-items: flex-start; transition: left 80ms linear, top 80ms linear'
            {{place peer.pointer peer.user.color}}
          >
            <svg width='14' height='18' viewBox='0 0 14 18' style='fill: var(--dovetail-cursor)'>
              <path d='M0 0 L0 15 L4 11 L7 18 L9.5 17 L6.5 10 L12 10 Z' stroke='white' />
            </svg>
            <span
              style='margin-block-start: 0.75rem; padding: 0.125rem 0.375rem; border-radius: 0.25rem; font-size: 0.75rem; white-space: nowrap; color: white; background: var(--dovetail-cursor)'
            >{{peer.user.name}}</span>
          </div>
        {{/each}}
      </div>
    </div>
  </template>
}

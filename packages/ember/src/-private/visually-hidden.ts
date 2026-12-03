import { htmlSafe } from '@ember/template'

/**
 * The style of text that a screen reader reads but the screen does not show. It is inline, so
 * the host needs no `.sr-only` class and no CSS of the addon.
 */
export const VISUALLY_HIDDEN = htmlSafe(
  'position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap',
)

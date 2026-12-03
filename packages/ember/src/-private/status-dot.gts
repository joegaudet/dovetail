import type { TOC } from '@ember/component/template-only'
import { htmlSafe } from '@ember/template'

// The colors of the dots. Joinery has no token for a green or an amber, so each one is a
// Dovetail token with a default that the host can change.
const AMBER = 'var(--dovetail-away, oklch(0.769 0.188 70.08))'
const COLORS: Record<string, string> = {
  online: 'var(--dovetail-online, oklch(0.627 0.194 149.214))',
  away: AMBER,
  connecting: AMBER,
  reconnecting: AMBER,
  offline: 'var(--muted-foreground)',
}

/** The background of a dot. The values are constants, not user input, so they are safe. */
export function dotColor(status: string) {
  return htmlSafe(`background: ${COLORS[status] ?? COLORS['offline']}`)
}

/** The style of a dot. */
export function dotStyle(status: string) {
  return htmlSafe(
    `display: inline-block; inline-size: 0.5rem; block-size: 0.5rem; border-radius: 9999px; ${dotColor(status).toString()}`,
  )
}

/** A small colored dot for a status. It is only decoration: the text says the status. */
const StatusDot: TOC<{ Args: { status: string }; Element: HTMLSpanElement }> = <template>
  <span aria-hidden='true' data-status={{@status}} style={{dotStyle @status}} ...attributes></span>
</template>

export default StatusDot

// An axe audit that also fails when axe checked no node for color-contrast. An element over
// the cells (or no styles) makes axe report every node as incomplete, and then a plain audit
// passes with no contrast check at all.
import axe from 'axe-core'
import type { Result } from 'axe-core'

const contrastNodes = (results: Result[]) =>
  results.find(rule => rule.id === 'color-contrast')?.nodes.length ?? 0

/**
 * Waits until the CSS transitions and animations of the page end, so axe reads the final
 * colors. A theme change fades the colors, and a toast fades in from opacity 0: its timer has
 * no test waiter, so `settled()` does not wait for it. Animations with no end (a skeleton
 * shimmer, a spinner) are not waited for.
 */
async function motionDone() {
  await new Promise(resolve => requestAnimationFrame(resolve))
  const finite = document
    .getAnimations()
    .filter(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime))
  await Promise.all(finite.map(animation => animation.finished.catch(() => undefined)))
}

export async function a11yAuditChecked(context: Element | string = '#ember-testing') {
  await motionDone()
  const result = await axe.run(context)
  const violations = result.violations.flatMap(rule =>
    rule.nodes.map(node => `${rule.id}: ${node.target.join(' ')}: ${node.failureSummary ?? ''}`),
  )
  if (violations.length > 0) throw new Error(`axe violations:\n${violations.join('\n')}`)
  const checked = contrastNodes(result.passes) + contrastNodes(result.violations)
  if (checked === 0) {
    throw new Error(
      `axe checked no node for color-contrast (${contrastNodes(result.incomplete)} incomplete)`,
    )
  }
}

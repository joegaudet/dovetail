// An axe audit that also fails when axe checked no node for color-contrast. An element over
// the cells (or no styles) makes axe report every node as incomplete, and then a plain audit
// passes with no contrast check at all.
import axe from 'axe-core'
import type { Result } from 'axe-core'

const contrastNodes = (results: Result[]) =>
  results.find(rule => rule.id === 'color-contrast')?.nodes.length ?? 0

export async function a11yAuditChecked(context: Element | string = '#ember-testing') {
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

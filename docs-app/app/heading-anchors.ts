import { modifier } from 'ember-modifier'
import { buttonAttributes, buttonClasses } from '@ember-joinery/ember'

/**
 * Gives each section heading (h2, h3 with an id) a link to itself, so a section can be shared,
 * then scrolls to the heading `hash` names. Pages render after the browser has already tried
 * the hash, so without this a link like `changesets.md#setup` lands at the top. Returns whether
 * the hash's target was there to scroll to.
 */
export function linkHeadings(element: HTMLElement, hash: string): boolean {
  for (const heading of element.querySelectorAll<HTMLElement>('h2[id], h3[id]')) {
    // An example's own headings belong to the example, not to the page's outline.
    if (heading.closest('.example') || heading.querySelector('a.heading-anchor')) continue
    const link = document.createElement('a')
    link.className = 'heading-anchor'
    link.href = `#${heading.id}`
    link.setAttribute('aria-label', `Link to “${heading.textContent?.trim()}”`)
    link.textContent = '#'
    heading.append(link)
  }
  const id = decodeURIComponent(hash.slice(1))
  const target = id ? element.querySelector(`[id="${CSS.escape(id)}"]`) : null
  target?.scrollIntoView()
  return Boolean(target)
}

/**
 * Gives each code sample of the prose a Joinery copy button. An example keeps its own code.
 */
export function addCopyButtons(element: HTMLElement): void {
  for (const pre of element.querySelectorAll<HTMLElement>('pre')) {
    if (pre.closest('.example') || pre.querySelector('.code-copy')) continue
    const code = pre.textContent ?? ''
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `${buttonClasses({ variant: 'outline', size: 'xs' })} code-copy`
    for (const [name, value] of Object.entries(
      buttonAttributes({ variant: 'outline', size: 'xs' }),
    ))
      if (value) button.setAttribute(name, value)
    button.textContent = 'Copy'
    button.addEventListener('click', () => {
      void navigator.clipboard?.writeText(code)
      button.textContent = 'Copied'
      setTimeout(() => (button.textContent = 'Copy'), 1500)
    })
    pre.prepend(button)
  }
}

/**
 * Runs once the page's prose is in the DOM, and again as parts of it render later (API docs,
 * examples): their headings get links too, and the hash scrolls once its target appears.
 */
export const headingAnchors = modifier((element: HTMLElement) => {
  let hash = window.location.hash
  const run = () => {
    if (linkHeadings(element, hash)) hash = ''
    addCopyButtons(element)
  }
  // Adding a link or a button is itself a mutation, but the second pass finds nothing new.
  const observer = new MutationObserver(run)
  observer.observe(element, { childList: true, subtree: true })
  run()
  return () => observer.disconnect()
})

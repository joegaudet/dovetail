import { module, test } from 'qunit'
import { addCopyButtons, linkHeadings } from 'docs-app/heading-anchors'

function prose(): HTMLElement {
  const element = document.createElement('article')
  element.innerHTML =
    '<h1>Title</h1><h2 id="setup">Setup</h2><p>…</p><h3 id="more">More</h3><h2>No id</h2>'
  return element
}

module('Unit | linkHeadings', function () {
  test('gives every h2 and h3 with an id a link to itself', function (assert) {
    const element = prose()
    linkHeadings(element, '')
    assert.dom('#setup a.heading-anchor', element).hasAttribute('href', '#setup')
    assert.dom('#more a.heading-anchor', element).hasAttribute('href', '#more')
    assert.dom('h1 a', element).doesNotExist()
    assert.strictEqual(element.querySelectorAll('a.heading-anchor').length, 2)
    assert.dom('#setup a.heading-anchor', element).hasAttribute('aria-label', 'Link to “Setup”')
  })

  test("leaves an example's own headings alone", function (assert) {
    const element = prose()
    element.insertAdjacentHTML(
      'beforeend',
      '<figure class="example"><div><h2 id="typography">Typography</h2></div></figure>',
    )
    linkHeadings(element, '')
    assert.dom('#typography a', element).doesNotExist()
    assert.strictEqual(element.querySelectorAll('a.heading-anchor').length, 2)
  })

  test('scrolls to the heading the hash names', function (assert) {
    const element = prose()
    const scrolled: string[] = []
    element.querySelector('#more')!.scrollIntoView = () => scrolled.push('more')
    assert.true(linkHeadings(element, '#more'), 'it found the target')
    assert.deepEqual(scrolled, ['more'])
  })

  test('ignores a hash that names nothing, and running twice adds one link', function (assert) {
    const element = prose()
    assert.false(linkHeadings(element, '#nothing'), 'not there (yet)')
    linkHeadings(element, '')
    assert.strictEqual(element.querySelectorAll('a.heading-anchor').length, 2)
  })
})

module('Unit | addCopyButtons', function () {
  function page(): HTMLElement {
    const element = document.createElement('article')
    element.innerHTML =
      '<pre><code>pnpm add x</code></pre><figure class="example"><pre><code>a</code></pre></figure>'
    return element
  }

  test('gives each code sample of the prose a copy button, and none to an example', function (assert) {
    const element = page()
    addCopyButtons(element)
    assert.strictEqual(element.querySelectorAll('.code-copy').length, 1)
    assert.dom('pre > .code-copy', element).hasText('Copy')
    assert.dom('pre > .code-copy', element).hasAttribute('type', 'button')
    assert.dom('.example .code-copy', element).doesNotExist()
  })

  test('running twice adds one button', function (assert) {
    const element = page()
    addCopyButtons(element)
    addCopyButtons(element)
    assert.strictEqual(element.querySelectorAll('.code-copy').length, 1)
  })

  test('the button copies the code, without its own label', async function (assert) {
    const element = page()
    addCopyButtons(element)
    const copied: string[] = []
    const clipboard = navigator.clipboard
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void copied.push(text) },
    })
    try {
      element.querySelector<HTMLButtonElement>('.code-copy')!.click()
      await Promise.resolve()
      assert.deepEqual(copied, ['pnpm add x'])
    } finally {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard })
    }
  })
})

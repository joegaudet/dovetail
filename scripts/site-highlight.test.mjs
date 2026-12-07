// Tests of the code blocks of the landing page (docs/site/index.html). `pnpm test` runs them with
// `node --test scripts/*.test.mjs`.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { localLinks } from './site-links.mjs'

const html = readFileSync(new URL('../docs/site/index.html', import.meta.url), 'utf8')
const css = readFileSync(new URL('../docs/site/site.css', import.meta.url), 'utf8')

/** Each code block of the page: the attributes of its `<pre>`, and the HTML in its `<code>`. */
const blocks = [...html.matchAll(/<pre([^>]*)>\s*<code[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/g)].map(
  ([, attrs, body]) => ({ attrs, body, start: body.replace(/<[^>]+>/g, '').slice(0, 40) }),
)

/** The relative luminance of a `#rrggbb` colour (WCAG 2.2). */
const luminance = hex => {
  const [r, g, b] = [1, 3, 5]
    .map(at => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The contrast ratio of two `#rrggbb` colours (WCAG 2.2). */
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

describe('the code blocks of docs/site/index.html', () => {
  it('finds each code block of the page', () => {
    assert.ok(blocks.length > 0, 'the page has code blocks')
    assert.equal(blocks.length, html.match(/<pre[\s>]/g).length, 'each <pre> has one <code>')
  })

  it('names the language of each code block in data-lang', () => {
    for (const { attrs, start } of blocks)
      assert.match(attrs, /^\s+data-lang="[\w-]+"\s*$/, `the block "${start}" names no language`)
  })

  it('gives each token of each code block a colour, so Shiki highlighted it', () => {
    for (const { body, start } of blocks) {
      assert.match(body, /<span class="line">/, `the block "${start}" is not highlighted`)
      const rest = body
        .replace(
          /<span style="color:light-dark\(#[0-9a-fA-F]{6}, #[0-9a-fA-F]{6}\)[^"]*">[^<]*<\/span>/g,
          '',
        )
        .replace(/<span class="line">|<\/span>/g, '')
      assert.match(rest, /^\s*$/, `the block "${start}" has text with no colour: ${rest.trim()}`)
    }
  })

  it('gives each token a colour with WCAG AA contrast (4.5:1) on the light and dark code background', () => {
    // A code block follows the page (BRAND.md section 11): `--code-bg: light-dark(<light>, <dark>)`.
    const [, light, dark] = css.match(
      /--code-bg:\s*light-dark\((#[0-9a-fA-F]{6}),\s*(#[0-9a-fA-F]{6})\)/,
    )
    for (const { body, start } of blocks)
      for (const [, onLight, onDark] of body.matchAll(
        /color:light-dark\((#[0-9a-fA-F]{6}), (#[0-9a-fA-F]{6})\)/g,
      ))
        for (const [colour, background] of [
          [onLight, light],
          [onDark, dark],
        ])
          assert.ok(
            contrast(colour, background) >= 4.5,
            `${colour} on ${background} in "${start}": ${contrast(colour, background).toFixed(2)}`,
          )
  })

  it('loads no script from another host, so no highlighter runs in the browser', () => {
    for (const [, src] of html.matchAll(/<script[^>]*\ssrc="([^"]*)"/g))
      assert.doesNotMatch(src, /^(https?:)?\/\//, src)
  })

  it('adds no link from a code block to the link check of site-links.mjs', () => {
    const withoutCode = html.replace(/<pre[\s>][\s\S]*?<\/pre>/g, '')
    assert.deepEqual(localLinks(html), localLinks(withoutCode))
  })

  it('is current: `pnpm site:highlight` changes nothing in the page', async () => {
    const { highlightPage } = await import('./site-highlight.mjs')
    assert.equal(await highlightPage(html), html, 'run `pnpm site:highlight`')
  })
})

describe('highlightBlocks', () => {
  it('highlights a block, keeps its text, and gives the same HTML when it runs again', async () => {
    const { highlightBlocks } = await import('./site-highlight.mjs')
    const block =
      '<pre data-lang="typescript"><code>if (a &lt; b &amp;&amp; c) f(\'x\')</code></pre>'
    const once = await highlightBlocks(block)
    // The two themes of BRAND.md section 11: the block follows the light or dark page.
    assert.match(
      once,
      /^<pre data-lang="typescript"><code><span class="line"><span style="color:light-dark\(#[0-9A-F]{6}, #[0-9A-F]{6}\)/,
    )
    assert.equal(
      once
        .replace(/<[^>]+>/g, '')
        .replace(/&#x3C;/g, '<')
        .replace(/&#x26;/g, '&'),
      "if (a < b && c) f('x')",
    )
    assert.equal(await highlightBlocks(once), once)
  })

  it('refuses a code block that names no language', async () => {
    const { highlightBlocks } = await import('./site-highlight.mjs')
    await assert.rejects(highlightBlocks('<pre><code>pnpm add x</code></pre>'), /data-lang/)
  })
})

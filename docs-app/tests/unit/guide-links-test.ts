import { module, test } from 'qunit'

/** The source of each guide page, by its path: `<section>/<page>.md`. */
const SOURCES = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('../../app/templates/**/*.md', {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).map(([path, source]) => [path.replace('../../app/templates/', ''), source]),
)

/** The targets of the markdown links of a page, outside its code blocks. */
function links(source: string): string[] {
  const prose = source.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
  return [...prose.matchAll(/\]\(([^)\s]+)\)/g)].map(match => match[1]!)
}

/** The page that a link of `page` goes to, or undefined for a link out of the guide. */
function target(page: string, href: string): string | undefined {
  if (/^[a-z]+:/i.test(href) || href.startsWith('#')) return undefined
  return new URL(href, `https://guide.test/${page}`).pathname.slice(1)
}

module('Unit | guide links', function () {
  test('each link between pages is relative, so it works under any root URL', function (assert) {
    const absolute = Object.entries(SOURCES).flatMap(([page, source]) =>
      links(source)
        .filter(href => href.startsWith('/'))
        .map(href => `${page} → ${href}`),
    )
    assert.deepEqual(absolute, [])
  })

  test('each link between pages goes to a page that exists', function (assert) {
    const broken = Object.entries(SOURCES).flatMap(([page, source]) =>
      links(source)
        .map(href => ({ href, to: target(page, href) }))
        .filter(({ to }) => to !== undefined && !(to in SOURCES))
        .map(({ href }) => `${page} → ${href}`),
    )
    assert.deepEqual(broken, [])
  })

  test('the check finds a broken link', function (assert) {
    assert.strictEqual(target('tutorial/server.md', 'client.md'), 'tutorial/client.md')
    assert.strictEqual(
      target('tutorial/server.md', '../features/auth-hooks.md#x'),
      'features/auth-hooks.md',
    )
    assert.strictEqual(target('tutorial/server.md', 'https://example.com/'), undefined)
    assert.deepEqual(links('[a](b.md) `[c](d.md)`\n```ts\n[e](f.md)\n```'), ['b.md'])
  })
})

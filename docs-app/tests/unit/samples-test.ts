import { module, test } from 'qunit'

/**
 * Each region of an example test (`// #region <name>` to `// #endregion`) is a sample of the
 * guide. The page shows it in a code block, so the code of the page is the code that runs.
 */
const EXAMPLES = import.meta.glob<string>('../examples/*.{ts,gts}', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const PAGES = import.meta.glob<string>('../../app/templates/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** The regions of an example test, by name. */
function regions(source: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const match of source.matchAll(/\/\/ #region (\S+)\n([\s\S]*?)\n\s*\/\/ #endregion/g)) {
    found.set(match[1]!, match[2]!)
  }
  return found
}

/** The code blocks of a page. */
function codeBlocks(source: string): string[] {
  return [...source.matchAll(/```[a-z]*\n([\s\S]*?)\n```/g)].map(match => match[1]!)
}

/**
 * The code without its white space and its trailing commas. Prettier wraps a line of a test
 * (indented) and of a page (not indented) at other places, and the tokens stay the same.
 */
function tokens(code: string): string {
  return code.replace(/\s+/g, '').replace(/,([)\]}])/g, '$1')
}

const BLOCKS = new Set(Object.values(PAGES).flatMap(codeBlocks).map(tokens))

module('Unit | guide samples', function () {
  test('each region of an example test is a code block of a page', function (assert) {
    const names = Object.entries(EXAMPLES).flatMap(([file, source]) =>
      [...regions(source)].map(([name, code]) => ({ name: `${file} ${name}`, code })),
    )
    assert.true(names.length > 0, 'there are samples')
    const missing = names.filter(({ code }) => !BLOCKS.has(tokens(code))).map(({ name }) => name)
    assert.deepEqual(missing, [])
  })

  test('the check finds a region and ignores the layout', function (assert) {
    const source = 'a\n    // #region one\n    foo(\n      1,\n    )\n    // #endregion\nb'
    assert.deepEqual([...regions(source)], [['one', '    foo(\n      1,\n    )']])
    assert.strictEqual(tokens('foo(\n  1,\n)'), tokens('foo(1)'))
    assert.deepEqual(codeBlocks('x\n```ts\nfoo(1)\n```\n'), ['foo(1)'])
  })
})

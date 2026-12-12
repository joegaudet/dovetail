// @vitest-environment jsdom
import { afterEach, describe, it } from 'vitest'
import userEvent from '@testing-library/user-event'
import { dom as domEnv } from '@harnessed-ts/dom'
import { role } from '@harnessed-ts/core'
import '@harnessed-ts/should/register'
import { HeadingAnchorHarness } from '../src/index.ts'

const dom = () => domEnv({ user: userEvent.setup() })

const show = (html: string) => {
  document.body.innerHTML = html
}

describe('HeadingAnchorHarness', () => {
  afterEach(() => show(''))

  it('finds each link that a heading has to itself, and reads its href', async () => {
    show(
      '<h2 id="setup">Setup<a href="#setup" aria-label="Link to “Setup”">#</a></h2>' +
        '<a href="/other">Other</a>',
    )
    await new HeadingAnchorHarness(dom()).count.should.equal(1)
    await new HeadingAnchorHarness(dom()).href.should.equal('#setup')
  })

  it('is absent in a heading with no link', async () => {
    show(
      '<h1>Title</h1><h2 id="setup">Setup<a href="#setup" aria-label="Link to “Setup”">#</a></h2>',
    )
    await new HeadingAnchorHarness(dom(), [role('heading', { level: 1 })]).should.be.absent()
  })
})

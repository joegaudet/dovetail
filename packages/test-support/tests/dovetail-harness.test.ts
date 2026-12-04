// @vitest-environment jsdom
import { afterEach, describe, it } from 'vitest'
import userEvent from '@testing-library/user-event'
import { dom as domEnv } from '@harnessed-ts/dom'
import { Harness, testId } from '@harnessed-ts/core'
import '@harnessed-ts/should/register'
import { DovetailHarness } from '../src/index.ts'

/** A harness the way M4 writes one: a subclass with its own host. */
@Harness({ host: testId('connection-badge') })
class BadgeHarness extends DovetailHarness {}

const dom = () => domEnv({ user: userEvent.setup() })

const show = (html: string) => {
  document.body.innerHTML = html
}

describe('DovetailHarness', () => {
  afterEach(() => show(''))

  it('reads the state and the text of the host of a subclass', async () => {
    show('<span data-testid="connection-badge" data-state="offline"> Offline · 3 queued </span>')
    const badge = new BadgeHarness(dom())
    await badge.state.should.equal('offline')
    await badge.text.should.equal('Offline · 3 queued')
  })

  it('gives null for a host with no state', async () => {
    show('<span data-testid="connection-badge">Online</span>')
    await new BadgeHarness(dom()).state.should.be.null()
  })

  it('reads any host with `at`, and is absent when the host is not there', async () => {
    show('<output data-testid="sync-status" data-state="synced">All changes saved</output>')
    const status = DovetailHarness.at(dom(), testId('sync-status'))
    await status.state.should.equal('synced')
    await DovetailHarness.at(dom(), testId('inbox')).should.be.absent()
  })

  it('finds its own host by default', async () => {
    show('<div data-testid="dovetail" data-state="ready">Dovetail</div>')
    await new DovetailHarness(dom()).state.should.equal('ready')
  })
})

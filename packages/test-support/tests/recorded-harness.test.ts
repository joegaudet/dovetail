// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import userEvent from '@testing-library/user-event'
import { configure, getConfig } from '@harnessed-ts/core'
import { dom as domEnv } from '@harnessed-ts/dom'
import '@harnessed-ts/should/register'
import { RecordedHarness } from '../src/index.ts'

const dom = () => domEnv({ user: userEvent.setup() })

describe('RecordedHarness', () => {
  const { defaultTimeout, retryAssertions } = getConfig()
  afterEach(() => configure({ defaultTimeout, retryAssertions }))

  it('reads the value of the test, with no element on the page', async () => {
    const warnings: string[] = []
    await RecordedHarness.of(dom(), () => warnings)
      .value()
      .should.deep.equal([])
  })

  it('reads a value that a promise gives', async () => {
    await RecordedHarness.of(dom(), () => Promise.resolve('deleted'))
      .value()
      .should.equal('deleted')
  })

  it('reads the value again on each try under retryAssertions', async () => {
    configure({ retryAssertions: true })
    let reads = 0
    await RecordedHarness.of(dom(), () => ++reads)
      .value()
      .should.equal(3)
  })

  it('fails with the value that it read last', async () => {
    configure({ retryAssertions: true, defaultTimeout: 100 })
    const failure = await RecordedHarness.of(dom(), () => 1)
      .value()
      .should.equal(2)
      .then(
        () => null,
        (error: unknown) => error as { actual?: unknown; expected?: unknown },
      )
    expect(failure).toMatchObject({ actual: 1, expected: 2 })
  })

  it('needs its read', async () => {
    await expect(new RecordedHarness(dom()).value()).rejects.toThrow(
      'RecordedHarness: give the read with RecordedHarness.of',
    )
  })
})

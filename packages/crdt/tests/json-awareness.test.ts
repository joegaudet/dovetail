import { describe, expect, it } from 'vitest'
import { JsonAwareness } from '../src/index.ts'
import type { AwarenessChange } from '../src/index.ts'

describe('JsonAwareness', () => {
  it('starts with an empty local state, and tells the listeners about local and remote changes', () => {
    const awareness = new JsonAwareness('me')
    const seen: AwarenessChange[] = []
    awareness.onChange(change => seen.push(change))
    expect(awareness.getLocalState()).toEqual({})
    awareness.setLocalStateField('typing', true)
    awareness.setLocalStateField('typing', true)
    awareness.applyRemoteState('s2', { typing: false })
    awareness.applyRemoteState('s2', null)
    expect(seen).toEqual([
      { added: [], updated: ['me'], removed: [], local: true },
      { added: ['s2'], updated: [], removed: [], local: false },
      { added: [], updated: [], removed: ['s2'], local: false },
    ])
    expect(awareness.getStates()).toEqual(new Map([['me', { typing: true }]]))
  })
})

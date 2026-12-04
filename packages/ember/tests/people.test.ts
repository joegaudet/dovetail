import { describe, expect, it } from 'vitest'
import type { Presence, PresencePeer, PresenceState } from '@dovetail-ts/core'
import {
  describeError,
  describeWrite,
  initials,
  people,
  relativePointer,
  typingNames,
} from '../src/people.ts'

const presence = (name: string, more: Partial<Presence> = {}): Presence => ({
  user: { id: name.toLowerCase(), name, color: '#000' },
  status: 'online',
  typing: false,
  pointer: null,
  extra: {},
  ...more,
})
const peer = (name: string, clientId: string, more: Partial<Presence> = {}): PresencePeer => ({
  clientId,
  ...presence(name, more),
})
const state = (peers: PresencePeer[]): PresenceState => ({ self: presence('Ana'), peers })

describe('people', () => {
  it('puts the local user first, then each user once', () => {
    const list = people(state([peer('Ben', 'a'), peer('Ben', 'b'), peer('Cy', 'c')]), {
      max: 5,
      includeSelf: true,
    })
    expect(list.visible.map(p => p.name)).toEqual(['Ana', 'Ben', 'Cy'])
    expect(list.visible[0]?.self).toBe(true)
    expect(list.hidden).toEqual([])
  })

  it('shows a user as online when one of the clients of the user is online', () => {
    const list = people(
      state([peer('Ben', 'a', { status: 'away' }), peer('Ben', 'b', { status: 'online' })]),
      { max: 5, includeSelf: false },
    )
    expect(list.visible.map(p => [p.name, p.status])).toEqual([['Ben', 'online']])
  })

  it('keeps at most `max` people visible, and the others hidden', () => {
    const list = people(state([peer('Ben', 'a'), peer('Cy', 'b'), peer('Di', 'c')]), {
      max: 2,
      includeSelf: true,
    })
    expect(list.visible.map(p => p.name)).toEqual(['Ana', 'Ben'])
    expect(list.hidden.map(p => p.name)).toEqual(['Cy', 'Di'])
  })
})

describe('typingNames', () => {
  it('gives the names of the peers that type, each user once', () => {
    const names = typingNames(
      state([
        peer('Ben', 'a', { typing: true }),
        peer('Ben', 'b', { typing: true }),
        peer('Cy', 'c'),
      ]),
    )
    expect(names).toEqual(['Ben'])
  })
})

describe('initials', () => {
  it('takes the first letter of the first two words', () => {
    expect(initials('Ana Lima')).toBe('AL')
    expect(initials('ben')).toBe('B')
    expect(initials('  ')).toBe('?')
  })
})

describe('relativePointer', () => {
  const box = { left: 100, top: 50, width: 200, height: 100 }

  it('gives the position as a fraction of the box', () => {
    expect(relativePointer(200, 75, box)).toEqual({ x: 0.5, y: 0.25 })
  })

  it('keeps the position in the box', () => {
    expect(relativePointer(0, 500, box)).toEqual({ x: 0, y: 1 })
  })

  it('gives 0 for a box with no size', () => {
    expect(relativePointer(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual({
      x: 0,
      y: 0,
    })
  })
})

describe('describeWrite', () => {
  it('names the record of a write', () => {
    expect(describeWrite({ op: 'upsert', document: { data: { type: 'note', id: '1' } } })).toBe(
      'Save note 1',
    )
    expect(describeWrite({ op: 'delete', ref: { type: 'note', id: '2' } })).toBe('Delete note 2')
    expect(
      describeWrite({
        op: 'upsert',
        document: {
          data: [
            { type: 'note', id: '1' },
            { type: 'note', id: '2' },
          ],
        },
      }),
    ).toBe('Save 2 records')
  })
})

describe('describeError', () => {
  it('gives the detail, then the title, then the status', () => {
    expect(describeError(422, [{ title: 'Invalid', detail: 'The title is empty' }])).toBe(
      'The title is empty',
    )
    expect(describeError(422, [{ title: 'Invalid' }])).toBe('Invalid')
    expect(describeError(403, [])).toBe('The server refused the change (403)')
  })
})

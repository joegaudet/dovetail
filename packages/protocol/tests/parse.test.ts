import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LIMITS,
  MAX_TRACEPARENT_LENGTH,
  MAX_TRACESTATE_LENGTH,
  encodeMessage,
  parseMessage,
  traceContextOf,
} from '../src/index.ts'
import type { ClientMessage, Message, ParseResult, ServerMessage } from '../src/index.ts'

const doc = {
  data: { type: 'note', id: '1', attributes: { title: 'Plan', tags: ['a'], body: null } },
}

/** One valid example of each client message. */
const CLIENT: ClientMessage[] = [
  { type: 'hello', versions: [1], token: 't0k3n', client: { name: 'dovetail', version: '0.0.0' } },
  { type: 'join', id: 'r1', room: 'note:1' },
  { type: 'join', id: 'r2', room: 'note:1', since: 'c9' },
  { type: 'leave', id: 'r3', room: 'note:1' },
  { type: 'write', id: 'r4', room: 'note:1', op: { op: 'upsert', document: doc } },
  { type: 'write', id: 'r5', room: 'note:1', op: { op: 'delete', ref: { type: 'note', id: '1' } } },
  { type: 'doc-update', room: 'note:1', doc: 'body', update: 'AAEC' },
  { type: 'doc-sync', room: 'note:1', doc: 'body', step: 1, stateVector: 'AA==' },
  { type: 'doc-sync', room: 'note:1', doc: 'body', step: 2, update: 'AAEC' },
  { type: 'awareness', room: 'note:1', state: { user: { id: 'u1' }, typing: true } },
  { type: 'awareness', room: 'note:1', state: null },
  { type: 'ping', id: 'p1' },
]

/** One valid example of each server message. */
const SERVER: ServerMessage[] = [
  { type: 'welcome', version: 1, session: 's1', user: { id: 'u1' } },
  { type: 'ack', ref: 'r1' },
  { type: 'ack', ref: 'r4', cursor: 'c10', document: doc },
  { type: 'ack', ref: 'j1', cursor: 'c12', reset: true },
  {
    type: 'reject',
    ref: 'r4',
    status: 422,
    errors: [
      {
        status: '422',
        title: 'Invalid',
        detail: 'title is blank',
        source: { pointer: '/data/attributes/title' },
      },
    ],
  },
  { type: 'error', code: 'invalid-message', message: 'type is missing' },
  { type: 'error', ref: 'r1', code: 'forbidden', message: 'not allowed' },
  {
    type: 'feed',
    room: 'note:1',
    cursor: 'c11',
    ops: [
      { op: 'upsert', document: doc },
      { op: 'delete', ref: { type: 'note', id: '2' } },
    ],
  },
  { type: 'doc-update', room: 'note:1', doc: 'body', update: 'AAEC', origin: 's2' },
  { type: 'doc-sync', room: 'note:1', doc: 'body', step: 2, update: 'AAEC' },
  { type: 'awareness', room: 'note:1', clientId: 's2', state: { user: { id: 'u2' } } },
  { type: 'awareness', room: 'note:1', clientId: 's2', state: null },
  { type: 'pong', ref: 'p1' },
]

const failure = (result: ParseResult<Message>) => {
  if (result.ok) throw new Error('the message was accepted')
  return result.error
}

describe('parseMessage', () => {
  it.each(CLIENT.map(m => [m.type, m]))('accepts a client %s message', (_type, message) => {
    expect(parseMessage(message, { from: 'client' })).toEqual({ ok: true, message })
  })

  it.each(SERVER.map(m => [m.type, m]))('accepts a server %s message', (_type, message) => {
    expect(parseMessage(message, { from: 'server' })).toEqual({ ok: true, message })
  })

  it('accepts the encoded text of each message', () => {
    for (const message of [...CLIENT, ...SERVER]) {
      expect(parseMessage(encodeMessage(message))).toEqual({ ok: true, message })
    }
  })

  it('refuses a message from the wrong side', () => {
    expect(
      failure(parseMessage({ type: 'welcome', version: 1, session: 's' }, { from: 'client' })),
    ).toMatchObject({
      code: 'invalid-message',
      path: 'type',
    })
    expect(failure(parseMessage({ type: 'hello', versions: [1] }, { from: 'server' })).path).toBe(
      'type',
    )
  })

  it('refuses text that is not JSON, and JSON that is not an object', () => {
    expect(failure(parseMessage('{nope'))).toMatchObject({ code: 'invalid-message', path: '' })
    expect(failure(parseMessage('[1,2]')).path).toBe('')
    expect(failure(parseMessage(null)).path).toBe('')
  })

  it('refuses an unknown type', () => {
    expect(failure(parseMessage({ type: 'shout' }))).toMatchObject({ path: 'type' })
  })

  it('names the path of the first wrong field', () => {
    expect(failure(parseMessage({ type: 'join', id: 'r1' })).path).toBe('room')
    expect(failure(parseMessage({ type: 'join', id: '', room: 'a' })).path).toBe('id')
    expect(failure(parseMessage({ type: 'hello', versions: [1, 'two'] })).path).toBe('versions[1]')
    expect(failure(parseMessage({ type: 'reject', ref: 'r', status: 500, errors: [] })).path).toBe(
      'status',
    )
    expect(
      failure(
        parseMessage({
          type: 'write',
          id: 'r',
          room: 'a',
          op: { op: 'delete', ref: { type: 'note' } },
        }),
      ).path,
    ).toBe('op.ref.id')
    expect(
      failure(parseMessage({ type: 'doc-sync', room: 'a', doc: 'd', step: 3, update: 'AA==' }))
        .path,
    ).toBe('step')
    expect(
      failure(parseMessage({ type: 'doc-update', room: 'a', doc: 'd', update: '%%%' })).path,
    ).toBe('update')
  })

  it('accepts a partial notification only in a client write to a per-user room', () => {
    const partial = {
      type: 'notification',
      id: 'n1',
      attributes: { readAt: '2026-12-03T10:00:00Z' },
    }
    const write = (room: string, data: unknown) => ({
      type: 'write',
      id: 'w1',
      room,
      op: { op: 'upsert', document: { data } },
    })
    expect(parseMessage(write('user:u1', partial), { from: 'client' }).ok).toBe(true)
    expect(
      parseMessage(write('user:u1', { type: 'notification', id: 'n1' }), { from: 'client' }).ok,
    ).toBe(true)
    expect(failure(parseMessage(write('note:1', partial), { from: 'client' })).path).toBe(
      'op.document.data.attributes.verb',
    )
    const bad = { ...partial, attributes: { readAt: 'yesterday' } }
    expect(failure(parseMessage(write('user:u1', bad), { from: 'client' })).path).toBe(
      'op.document.data.attributes.readAt',
    )
    const feed = {
      type: 'feed',
      room: 'user:u1',
      cursor: 'c1',
      ops: [{ op: 'upsert', document: { data: partial } }],
    }
    expect(failure(parseMessage(feed, { from: 'server' })).path).toBe(
      'ops[0].document.data.attributes.verb',
    )
  })

  it('refuses an ack with a reset that is not a boolean', () => {
    expect(
      failure(parseMessage({ type: 'ack', ref: 'j1', reset: 'yes' }, { from: 'server' })).path,
    ).toBe('reset')
  })

  it('refuses a JSON:API document with a resource that has no type or id', () => {
    const bad = {
      type: 'write',
      id: 'r',
      room: 'a',
      op: { op: 'upsert', document: { data: { id: '1' } } },
    }
    expect(failure(parseMessage(bad)).path).toBe('op.document.data.type')
    const many = {
      ...bad,
      op: { op: 'upsert', document: { data: [{ type: 'n', id: '1' }, { type: 'n' }] } },
    }
    expect(failure(parseMessage(many)).path).toBe('op.document.data[1].id')
  })

  it('refuses values that JSON cannot carry', () => {
    const attributes = { when: new Date(0) }
    const bad = {
      type: 'write',
      id: 'r',
      room: 'a',
      op: { op: 'upsert', document: { data: { type: 'n', id: '1', attributes } } },
    }
    expect(failure(parseMessage(bad)).path).toBe('op.document.data.attributes.when')
    const nan = { type: 'awareness', room: 'a', state: { x: Number.NaN } }
    expect(failure(parseMessage(nan)).path).toBe('state.x')
  })
})

describe('the limits of parseMessage', () => {
  it('refuses text over the size limit before it parses it', () => {
    const text = encodeMessage({ type: 'join', id: 'r1', room: 'a' })
    const result = parseMessage(text, { limits: { maxMessageBytes: text.length - 1 } })
    expect(failure(result)).toMatchObject({ code: 'too-large', path: '' })
  })

  it('counts bytes, not characters', () => {
    const text = encodeMessage({ type: 'join', id: 'r1', room: 'é' })
    expect(parseMessage(text, { limits: { maxMessageBytes: text.length } }).ok).toBe(false)
  })

  it('refuses a room name or an id over its limit', () => {
    const room = 'r'.repeat(DEFAULT_LIMITS.maxNameLength + 1)
    expect(failure(parseMessage({ type: 'join', id: 'r1', room }))).toMatchObject({
      code: 'too-large',
      path: 'room',
    })
    const id = 'i'.repeat(DEFAULT_LIMITS.maxNameLength + 1)
    expect(failure(parseMessage({ type: 'ping', id })).path).toBe('id')
  })

  it('refuses a feed with more ops than the limit', () => {
    const ops = Array.from({ length: 3 }, (_, i) => ({
      op: 'delete',
      ref: { type: 'n', id: String(i) },
    }))
    const result = parseMessage(
      { type: 'feed', room: 'a', cursor: 'c', ops },
      { limits: { maxOps: 2 } },
    )
    expect(failure(result)).toMatchObject({ code: 'too-large', path: 'ops' })
  })

  it('refuses JSON nested deeper than the limit', () => {
    let state: Record<string, unknown> = {}
    const root = state
    for (let i = 0; i < 5; i++) {
      const next = {}
      state['x'] = next
      state = next
    }
    const result = parseMessage(
      { type: 'awareness', room: 'a', state: root },
      { limits: { maxDepth: 3 } },
    )
    expect(failure(result)).toMatchObject({ code: 'too-large' })
  })

  it('refuses a cycle', () => {
    const state: Record<string, unknown> = {}
    state['self'] = state
    expect(failure(parseMessage({ type: 'awareness', room: 'a', state })).code).toBe('too-large')
  })
})

const TRACEPARENT = '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01'

describe('the trace context (ADR 0029)', () => {
  const carriers: Message[] = [
    { type: 'hello', versions: [1] },
    { type: 'join', id: 'r1', room: 'note:1' },
    { type: 'leave', id: 'r3', room: 'note:1' },
    { type: 'write', id: 'r4', room: 'note:1', op: { op: 'upsert', document: doc } },
  ]

  it.each(carriers.map(m => [m.type, m]))('accepts it on a %s message', (_type, base) => {
    const message = { ...base, traceparent: TRACEPARENT, tracestate: 'vendor=opaque' }
    expect(parseMessage(message)).toEqual({ ok: true, message })
    expect(parseMessage(encodeMessage(message))).toEqual({ ok: true, message })
  })

  it.each(carriers.map(m => [m.type, m]))('checks it on a %s message', (_type, base) => {
    expect(failure(parseMessage({ ...base, traceparent: 7 }))).toMatchObject({
      code: 'invalid-message',
      path: 'traceparent',
    })
    expect(failure(parseMessage({ ...base, tracestate: 'a'.repeat(513) }))).toMatchObject({
      code: 'too-large',
      path: 'tracestate',
    })
  })

  it('has fixed limits that a host cannot make larger', () => {
    expect(MAX_TRACEPARENT_LENGTH).toBe(256)
    expect(MAX_TRACESTATE_LENGTH).toBe(512)
    const message = { type: 'join', id: 'r1', room: 'n', traceparent: 'a'.repeat(257) }
    const result = parseMessage(message, { limits: { maxNameLength: 1000 } })
    expect(failure(result)).toMatchObject({ code: 'too-large', path: 'traceparent' })
  })

  it('accepts only visible ASCII', () => {
    for (const bad of ['', 'a\tb', 'a\nb', 'caf\u00e9', '\u007f']) {
      const result = parseMessage({ type: 'leave', id: 'r1', room: 'n', traceparent: bad })
      expect(failure(result)).toMatchObject({ code: 'invalid-message', path: 'traceparent' })
    }
    const message = { type: 'leave', id: 'r1', room: 'n', traceparent: 'a b~!' }
    expect(parseMessage(message).ok).toBe(true)
  })

  it('gives a sender only the fields that parseMessage accepts (traceContextOf)', () => {
    const tracestate = 'vendor=opaque'
    expect(traceContextOf({})).toEqual({})
    expect(traceContextOf({ traceparent: TRACEPARENT })).toEqual({ traceparent: TRACEPARENT })
    // A propagator can write more headers to its carrier. Only the two fields go on a message.
    const carrier = { traceparent: TRACEPARENT, tracestate, baggage: 'a=b' }
    expect(traceContextOf(carrier)).toEqual({
      traceparent: TRACEPARENT,
      tracestate,
    })
    expect(traceContextOf({ traceparent: TRACEPARENT, tracestate: 'a'.repeat(513) })).toEqual({
      traceparent: TRACEPARENT,
    })
    for (const traceparent of [7, '', 'a\nb', 'a'.repeat(257)])
      expect(traceContextOf({ traceparent, tracestate })).toEqual({})
    expect(traceContextOf({ tracestate })).toEqual({})
  })

  // An old receiver has no check for these fields. The types that do not carry a trace context
  // show how it reads them: it ignores a field that it does not know.
  it('is an unknown field for a message type that does not carry it', () => {
    const message = { type: 'ping', id: 'p1', traceparent: 7, tracestate: null }
    expect(parseMessage(message, { from: 'client' })).toEqual({ ok: true, message })
    const ack = { type: 'ack', ref: 'r1', traceparent: '' }
    expect(parseMessage(ack, { from: 'server' })).toEqual({ ok: true, message: ack })
    // A feed does not carry the trace context of a writer (ADR 0029).
    const feed = { type: 'feed', room: 'note:1', cursor: 'c1', ops: [], traceparent: 7 }
    expect(parseMessage(feed, { from: 'server' })).toEqual({ ok: true, message: feed })
  })
})

/** The parity cases: the Ruby specs (protocol_spec.rb) run the same file. */
const PARITY = JSON.parse(readFileSync(new URL('./parity.json', import.meta.url), 'utf8')) as {
  name: string
  from: 'client' | 'server'
  limits?: Record<string, number>
  message: unknown
  ok?: true
  code?: string
  path?: string
}[]

describe('parity with Dovetail::Protocol.parse', () => {
  it.each(PARITY.map(c => [c.name, c]))('%s', (_name, c) => {
    for (const input of [c.message, JSON.stringify(c.message)]) {
      const result = parseMessage(input, { from: c.from, limits: c.limits })
      if (c.ok) expect(result.ok).toBe(true)
      else expect(failure(result)).toMatchObject({ code: c.code, path: c.path })
    }
  })
})

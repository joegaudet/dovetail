import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { engineSuite } from '../../crdt/tests/engine-suite.ts'
import { YjsDocHandle, yjsEngine } from '../src/index.ts'

const open: YjsDocHandle[] = []

function make(): YjsDocHandle {
  const handle = yjsEngine().create()
  open.push(handle)
  return handle
}

afterEach(() => {
  for (const handle of open.splice(0)) handle.destroy()
})

describe('yjsEngine', () => {
  engineSuite<YjsDocHandle>({
    engine: yjsEngine,
    capabilities: {
      tiptap: true,
      cursors: true,
      undo: true,
      history: true,
      commentAnchors: true,
      sheet: true,
      code: true,
    },
    insert: (handle, index, text, origin) =>
      handle.doc.transact(() => handle.doc.getText('body').insert(index, text), origin),
    delete: (handle, index, length) => handle.doc.getText('body').delete(index, length),
    text: handle => handle.doc.getText('body').toString(),
  })
})

describe('text', () => {
  it('is the Y.Text of the same name, for the Yjs bindings (y-codemirror.next)', () => {
    const handle = make()
    handle.text('code').insert(0, 'let x = 1')
    expect(handle.doc.getText('code').toString()).toBe('let x = 1')
    handle.doc.getText('code').insert(9, '0')
    expect(handle.text('code').toString()).toBe('let x = 10')
  })
})

describe('awareness', () => {
  it('keeps remote states in the y-protocols awareness under ids that are not the local id', () => {
    const b = make()
    b.awareness.applyRemoteState('s-a', { user: { name: 'Ann' } })
    const ids = [...b.yAwareness.getStates().keys()]
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
    expect(ids).toContain(b.doc.clientID)
  })
})

describe('versions', () => {
  it('restores the XML content of an editor', () => {
    const a = make()
    const fragment = a.doc.getXmlFragment('default')
    const paragraph = new Y.XmlElement('paragraph')
    paragraph.insert(0, [new Y.XmlText('one')])
    fragment.insert(0, [paragraph])
    const v1 = a.versions.create()
    fragment.delete(0, 1)
    expect(fragment.toString()).toBe('')
    a.versions.restore(v1.id)
    expect(fragment.toString()).toBe('<paragraph>one</paragraph>')
  })
})

it('is a YjsDocHandle', () => {
  expect(make()).toBeInstanceOf(YjsDocHandle)
})
